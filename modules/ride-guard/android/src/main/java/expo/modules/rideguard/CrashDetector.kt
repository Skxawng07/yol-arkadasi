package expo.modules.rideguard

import kotlin.math.acos
import kotlin.math.max
import kotlin.math.sqrt

const val G = 9.81

fun angleDeg(a: DoubleArray, b: DoubleArray): Double {
  val d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  val n = sqrt((a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) * (b[0] * b[0] + b[1] * b[1] + b[2] * b[2]))
  return if (n == 0.0) 0.0 else Math.toDegrees(acos((d / n).coerceIn(-1.0, 1.0)))
}

enum class Phase { IDLE, SUSPECT, ALERT }
enum class CrashEvent { ALERT, CLEARED, AUTO_SEND }

/**
 * Crash logic in stages, so a bike that slides before it stops is still caught:
 * 1. trigger while riding: impact ≥ 4 g, spin ≥ 300°/s, or tipped ≥ 60° from the riding position for 1.5 s;
 * 2. up to 30 s for the slide to end (speed ≤ 5 km/h for 5 s);
 * 3. alarm if the bike/phone lies tipped over (≥ 45°) or the impact was ≥ 6 g;
 * riding on (≥ 15 km/h for 10 s) clears it at any stage. Times are milliseconds.
 */
class CrashDetector(private val autoSendMs: Long = 5 * 60_000L) {
  var phase = Phase.IDLE; private set
  var reason = ""; private set
  var stillSince = 0L; private set

  private val speeds = ArrayDeque<Pair<Long, Double>>()
  private var speedKmh = 0.0
  private var speedAt = 0L
  private val riding = DoubleArray(3)
  private var learned = false
  private var gravity: DoubleArray? = null
  private var tippedSince = 0L
  private var stoppedSince = 0L
  private var movingSince = 0L
  private var triggerAt = 0L
  private var peakG = 0.0
  private var alertRef: DoubleArray? = null

  /** Degrees between the phone now and how it sat while riding; null until learned. */
  fun tilt(): Double? = gravity?.takeIf { learned }?.let { angleDeg(it, riding) }

  private fun speed(t: Long): Double? = if (speedAt > 0 && t - speedAt <= 5000) speedKmh else null
  private fun wasRiding(t: Long) = speeds.any { t - it.first <= 10_000 && it.second >= 20 }

  fun onLocation(t: Long, kmh: Double): CrashEvent? {
    speedKmh = kmh; speedAt = t
    speeds.addLast(t to kmh)
    while (speeds.isNotEmpty() && t - speeds.first().first > 30_000) speeds.removeFirst()
    movingSince = if (kmh >= 15) (if (movingSince == 0L) t else movingSince) else 0L
    stoppedSince = if (kmh <= 5) (if (stoppedSince == 0L) t else stoppedSince) else 0L
    return tick(t)
  }

  /** accG: accelerometer magnitude incl. gravity (m/s²); spin: gyroscope magnitude (rad/s); g: gravity vector. */
  fun onMotion(t: Long, accMag: Double, spin: Double, g: DoubleArray): CrashEvent? {
    gravity = g
    if (phase == Phase.IDLE && (speed(t) ?: 0.0) >= 15) {
      // Slow average (~10 s at 50 Hz): follows a shifted mount, not a single corner.
      // Positions far from it (a fall in progress) are not learned.
      if (!learned) { g.copyInto(riding); learned = true } else if (angleDeg(g, riding) < 35) for (i in 0..2) riding[i] = riding[i] * 0.998 + g[i] * 0.002
    }
    val tilt = tilt()
    tippedSince = if (tilt != null && tilt >= 60) (if (tippedSince == 0L) t else tippedSince) else 0L
    if (phase == Phase.IDLE && wasRiding(t)) {
      reason = when {
        accMag >= 4 * G -> "darbe"
        spin >= 5.2 -> "ani dönüş"
        tippedSince != 0L && t - tippedSince >= 1500 -> "devrilme"
        else -> ""
      }
      if (reason.isNotEmpty()) { phase = Phase.SUSPECT; triggerAt = t; peakG = 0.0 }
    }
    if (phase == Phase.SUSPECT) peakG = max(peakG, accMag / G)
    if (phase == Phase.ALERT) {
      val ref = alertRef ?: g.copyOf().also { alertRef = it }
      if ((speed(t) ?: 0.0) > 3 || angleDeg(g, ref) > 15) { stillSince = t; alertRef = g.copyOf() }
    }
    return tick(t)
  }

  /** Also called every second by the service, so the countdown runs without new samples. */
  fun tick(t: Long): CrashEvent? {
    // Counted from the trigger: riding before the crash does not count as riding on.
    val ridingOn = movingSince != 0L && t - max(movingSince, triggerAt) >= 10_000
    when (phase) {
      Phase.IDLE -> return null
      Phase.SUSPECT -> {
        if (ridingOn) return clear()
        val tipped = (tilt() ?: 0.0) >= 45
        val stopped = stoppedSince != 0L && t - stoppedSince >= 5000
        val noGps = speed(t) == null && t - triggerAt >= 10_000
        if ((stopped || noGps) && (tipped || peakG >= 6)) { phase = Phase.ALERT; triggerAt = t; stillSince = t; alertRef = gravity?.copyOf(); return CrashEvent.ALERT }
        if (stopped || t - triggerAt > 30_000) return clear()
        return null
      }
      Phase.ALERT -> {
        if (ridingOn) return clear()
        return if (t - stillSince >= autoSendMs) CrashEvent.AUTO_SEND else null
      }
    }
  }

  /** Test button: straight to the alarm. */
  fun forceAlert(t: Long) { phase = Phase.ALERT; reason = "test"; triggerAt = t; stillSince = t; alertRef = gravity?.copyOf() }

  /** After sending or cancelling. */
  fun reset() { phase = Phase.IDLE; reason = ""; peakG = 0.0; tippedSince = 0L; alertRef = null }
  private fun clear(): CrashEvent { reset(); return CrashEvent.CLEARED }
}

/**
 * Roll around the bike's forward axis since calibration (g0 = gravity with the bike upright); right lean positive.
 * bar: phone upright on the handlebar, screen facing the rider (forward = -z). tank: flat, top edge forward (forward = +y).
 * Pitch (hills, braking) is projected out.
 */
fun leanAngle(g0: DoubleArray, g: DoubleArray, mount: String): Double {
  val f = if (mount == "tank") doubleArrayOf(0.0, 1.0, 0.0) else doubleArrayOf(0.0, 0.0, -1.0)
  fun flat(v: DoubleArray): DoubleArray { val k = v[0] * f[0] + v[1] * f[1] + v[2] * f[2]; return DoubleArray(3) { v[it] - f[it] * k } }
  val p0 = flat(g0); val p = flat(g)
  val cx = p0[1] * p[2] - p0[2] * p[1]; val cy = p0[2] * p[0] - p0[0] * p[2]; val cz = p0[0] * p[1] - p0[1] * p[0]
  return -Math.toDegrees(Math.atan2(f[0] * cx + f[1] * cy + f[2] * cz, p0[0] * p[0] + p0[1] * p[1] + p0[2] * p[2]))
}
