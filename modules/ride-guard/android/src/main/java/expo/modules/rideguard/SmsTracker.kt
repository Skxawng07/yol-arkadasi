package expo.modules.rideguard

/**
 * Emergency SMS bookkeeping, per contact and per attempt, kept free of Android so it can be unit tested.
 * A contact confirmed as reached, by any attempt (a late result too), is never texted again.
 * A contact whose attempt failed is retried on its own, without waiting for the others.
 *
 * send(number, attempt) texts one contact and returns how many parts went to the phone, or null if it threw.
 * later(ms, action) runs action after ms. The phone's per-part results come back through result().
 */
class SmsTracker(
  private val maxTries: Int,
  private val send: (number: String, attempt: Int) -> Int?,
  private val later: (ms: Long, action: () -> Unit) -> Unit,
  private val onRetry: (notReached: Int) -> Unit,
  private val onDone: (reached: Int, gaveUp: Int) -> Unit,
) {
  companion object {
    // The phone waits up to 45 s for the network per attempt (3GPP TS 24.011, TR1M) and Android retries 3 more
    // times 2 s apart, about 186 s in all. Sending again sooner would only queue a second copy behind the first.
    // A failure ("no service") comes back at once and does not wait for this.
    const val TIMEOUT_MS = 200_000L
    /** Short at first, for a brief loss of signal; then every minute, so 10 tries cover about 8 minutes. */
    fun retryWait(tries: Int) = when (tries) { 1 -> 15_000L; 2 -> 30_000L; else -> 60_000L }
  }

  private val todo = mutableSetOf<String>()// contacts still being worked on
  private val reached = mutableSetOf<String>()
  private val gaveUp = mutableSetOf<String>()
  private val tries = mutableMapOf<String, Int>()
  private val latest = mutableMapOf<String, String>()// number -> key of its latest attempt
  private val waiting = mutableSetOf<String>()// a retry is already scheduled
  private val parts = mutableMapOf<String, Int>()// "attempt:number" -> parts not yet reported
  private val bad = mutableSetOf<String>()// "attempt:number" with a failed part
  private var attempt = 0// never reset, so results of a cancelled earlier message never mix in

  val active get() = todo.isNotEmpty()

  fun start(numbers: List<String>) {
    cancel()
    listOf(reached, gaveUp, bad).forEach { it.clear() }; tries.clear(); latest.clear()
    val all = numbers.distinct()
    todo.addAll(all)
    all.forEach { sendTo(it) }
  }

  fun cancel() { todo.clear(); waiting.clear(); parts.clear() }

  /** One part's result, as the phone reported it. */
  fun result(number: String, attempt: Int, ok: Boolean) {
    val key = "$attempt:$number"
    val left = parts[key] ?: return
    if (!ok) bad.add(key)
    if (left > 1) { parts[key] = left - 1; return }
    parts.remove(key)
    // A late "sent" from an earlier attempt counts too; a late failure only matters for the latest attempt.
    if (key !in bad) reach(number) else if (latest[number] == key) fail(number)
  }

  private fun sendTo(n: String) {
    if (n !in todo) return
    val key = "${++attempt}:$n"
    tries[n] = (tries[n] ?: 0) + 1; latest[n] = key
    val count = send(n, attempt) ?: return fail(n)
    parts[key] = count
    // No result in time counts as failed for now; the result is still listened for.
    later(TIMEOUT_MS) { if (latest[n] == key && key in parts) fail(n) }
  }

  private fun reach(n: String) {
    reached.add(n)
    if (todo.remove(n)) checkDone()
  }

  private fun fail(n: String) {
    if (n !in todo || n in waiting) return
    val t = tries[n] ?: 0
    if (t >= maxTries) { todo.remove(n); gaveUp.add(n); checkDone(); return }
    waiting.add(n)
    later(retryWait(t)) { waiting.remove(n); sendTo(n) }
    onRetry(todo.size)
  }

  private fun checkDone() { if (todo.isEmpty()) onDone(reached.size, gaveUp.size) }
}
