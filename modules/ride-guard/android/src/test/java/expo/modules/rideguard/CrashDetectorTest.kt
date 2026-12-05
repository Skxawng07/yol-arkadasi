package expo.modules.rideguard

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CrashDetectorTest {
  private val up = doubleArrayOf(0.0, G, 0.0)
  private val side = doubleArrayOf(G, 0.0, 0.0)

  /** Rides at [kmh] from [from] to [to] with the phone upright, 50 Hz motion and 1 Hz GPS. */
  private fun ride(d: CrashDetector, from: Long, to: Long, kmh: Double, g: DoubleArray = up): List<CrashEvent> {
    val out = mutableListOf<CrashEvent>()
    var t = from
    while (t < to) {
      if (t % 1000 == 0L) d.onLocation(t, kmh)?.let { out += it }
      d.onMotion(t, G, 0.1, g)?.let { out += it }
      t += 20
    }
    return out
  }

  @Test fun slideAfterHighside() {
    val d = CrashDetector()
    ride(d, 0, 20_000, 70.0)
    d.onMotion(20_000, 5 * G, 6.0, side)                 // impact and spin
    assertEquals(Phase.SUSPECT, d.phase)
    // slides for 4 s, slowing down, lying on its side
    assertEquals(emptyList<CrashEvent>(), ride(d, 20_020, 24_000, 35.0, side))
    val events = ride(d, 24_000, 31_000, 0.0, side)       // stopped
    assertEquals(listOf(CrashEvent.ALERT), events)
  }

  @Test fun lowsideWithoutImpact() {
    val d = CrashDetector()
    ride(d, 0, 20_000, 50.0)
    val tipped = doubleArrayOf(G * 0.9, G * 0.3, 0.0)       // ~ 72° over, no spike or spin
    ride(d, 20_000, 23_000, 30.0, tipped)
    assertEquals(Phase.SUSPECT, d.phase)
    assertEquals(listOf(CrashEvent.ALERT), ride(d, 23_000, 30_000, 0.0, tipped))
  }

  @Test fun potholeThenRideOn() {
    val d = CrashDetector()
    ride(d, 0, 20_000, 80.0)
    d.onMotion(20_000, 5 * G, 0.5, up)
    assertEquals(Phase.SUSPECT, d.phase)
    assertEquals(listOf(CrashEvent.CLEARED), ride(d, 20_020, 35_000, 80.0))
  }

  @Test fun potholeThenTrafficLight() {
    val d = CrashDetector()
    ride(d, 0, 20_000, 50.0)
    d.onMotion(20_000, 4.5 * G, 0.5, up)                  // under 6 g, phone stays upright
    ride(d, 20_020, 25_000, 20.0)
    assertEquals(listOf(CrashEvent.CLEARED), ride(d, 25_000, 32_000, 0.0))
  }

  @Test fun phoneDroppedWhileParked() {
    val d = CrashDetector()
    ride(d, 0, 30_000, 0.0)
    d.onMotion(30_000, 6 * G, 8.0, side)
    assertEquals(Phase.IDLE, d.phase)
  }

  @Test fun autoSendAfterStillnessAndRideOnClears() {
    val d = CrashDetector(autoSendMs = 60_000)
    d.onLocation(0, 0.0); d.onMotion(0, G, 0.0, side)
    d.forceAlert(0)
    assertNull(d.tick(30_000))
    d.onMotion(40_000, G, 0.0, up)                         // phone moved: clock restarts
    assertNull(d.tick(90_000))
    assertEquals(CrashEvent.AUTO_SEND, d.tick(100_001))
    val again = CrashDetector(); again.forceAlert(1000)
    assertEquals(listOf(CrashEvent.CLEARED), ride(again, 1000, 13_000, 40.0))
  }

  @Test fun leanMatchesTheAppFormula() {
    val r = Math.toRadians(30.0)
    assertEquals(30.0, leanAngle(up, doubleArrayOf(-G * Math.sin(r), G * Math.cos(r), 0.0), "bar"), 0.5)
    assertEquals(0.0, leanAngle(up, doubleArrayOf(0.0, G * Math.cos(r), G * Math.sin(r)), "bar"), 0.5)
    assertEquals(30.0, leanAngle(doubleArrayOf(0.0, 0.0, G), doubleArrayOf(-G * Math.sin(r), 0.0, G * Math.cos(r)), "tank"), 0.5)
  }
}
