package expo.modules.rideguard

import org.junit.Assert.assertEquals
import org.junit.Test

class SmsTrackerTest {
  /** A tracker on a fake clock: records every send, runs timers when [run] moves the clock. */
  private class Fake(parts: Int = 1, throws: Set<String> = emptySet()) {
    var now = 0L
    val sent = mutableListOf<Pair<String, Int>>()// (number, attempt)
    val timers = mutableListOf<Pair<Long, () -> Unit>>()
    var retries = 0
    var done: Pair<Int, Int>? = null
    val tracker = SmsTracker(10,
      send = { n, a -> if (n in throws) null else { sent += n to a; parts } },
      later = { ms, action -> timers += (now + ms) to action },
      onRetry = { retries++ },
      onDone = { r, g -> done = r to g })

    fun run(ms: Long) {
      val end = now + ms
      while (true) {
        val next = timers.filter { it.first <= end }.minByOrNull { it.first } ?: break
        timers.remove(next); now = next.first; next.second()
      }
      now = end
    }
    fun attemptsTo(n: String) = sent.filter { it.first == n }.map { it.second }
  }

  @Test fun failedContactIsRetriedAloneAfter15s() {
    val f = Fake()
    f.tracker.start(listOf("A", "B"))
    val a1 = f.attemptsTo("A").single()
    f.tracker.result("A", a1, ok = false)            // A fails at once, B has no result yet
    f.run(15_000)
    assertEquals(2, f.attemptsTo("A").size)          // A retried without waiting for B
    assertEquals(1, f.attemptsTo("B").size)
    f.tracker.result("A", f.attemptsTo("A")[1], ok = true)
    f.tracker.result("B", f.attemptsTo("B")[0], ok = true)
    assertEquals(2 to 0, f.done)
  }

  @Test fun reachedContactIsNeverTextedAgain() {
    val f = Fake()
    f.tracker.start(listOf("A", "B"))
    f.tracker.result("A", f.attemptsTo("A")[0], ok = true)
    f.tracker.result("B", f.attemptsTo("B")[0], ok = false)
    f.run(10 * 60_000)                               // B keeps failing silently (no results)
    assertEquals(1, f.attemptsTo("A").size)
  }

  @Test fun lateSentFromAnEarlierAttemptStopsTheRetries() {
    val f = Fake()
    f.tracker.start(listOf("A"))
    val first = f.attemptsTo("A")[0]
    f.run(SmsTracker.TIMEOUT_MS)                     // no result: counted as failed, retry planned in 15 s
    f.tracker.result("A", first, ok = true)          // the first copy did get out, late
    f.run(10 * 60_000)
    assertEquals(listOf(first), f.attemptsTo("A"))   // no second copy
    assertEquals(1 to 0, f.done)
  }

  @Test fun lateFailureOfAnOldAttemptIsIgnored() {
    val f = Fake()
    f.tracker.start(listOf("A"))
    val first = f.attemptsTo("A")[0]
    f.run(SmsTracker.TIMEOUT_MS + 15_000)            // timed out, second attempt sent
    assertEquals(2, f.attemptsTo("A").size)
    f.tracker.result("A", first, ok = false)         // old attempt's failure arrives late
    f.run(30_000)
    assertEquals(2, f.attemptsTo("A").size)          // no extra attempt for it
  }

  @Test fun waitsGrowAndItGivesUpAfter10Tries() {
    val f = Fake()
    f.tracker.start(listOf("A"))
    while (f.done == null) {
      f.tracker.result("A", f.attemptsTo("A").last(), ok = false)   // "no service": fails at once
      f.run(60_000)
    }
    assertEquals(10, f.attemptsTo("A").size)
    assertEquals(0 to 1, f.done)
    assertEquals(9, f.retries)
  }

  @Test fun retryWaits() {
    assertEquals(listOf(15_000L, 30_000L, 60_000L, 60_000L), (1..4).map { SmsTracker.retryWait(it) })
  }

  @Test fun multipartCountsOnlyWhenEveryPartIsSent() {
    val f = Fake(parts = 2)
    f.tracker.start(listOf("A"))
    val a = f.attemptsTo("A")[0]
    f.tracker.result("A", a, ok = true)
    assertEquals(null, f.done)                       // one of two parts
    f.tracker.result("A", a, ok = true)
    assertEquals(1 to 0, f.done)
  }

  @Test fun duplicateNumbersAreTextedOnce() {
    val f = Fake()
    f.tracker.start(listOf("A", "A"))
    assertEquals(1, f.attemptsTo("A").size)
  }

  @Test fun sendThatThrowsIsRetried() {
    val f = Fake(throws = setOf("A"))
    f.tracker.start(listOf("A"))
    assertEquals(1, f.retries)
  }

  @Test fun cancelStopsEverything() {
    val f = Fake()
    f.tracker.start(listOf("A"))
    f.tracker.result("A", f.attemptsTo("A")[0], ok = false)
    f.tracker.cancel()
    f.run(10 * 60_000)
    assertEquals(1, f.attemptsTo("A").size)
    assertEquals(null, f.done)
  }
}
