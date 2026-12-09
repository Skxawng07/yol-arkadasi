package expo.modules.rideguard

import android.content.Context
import android.content.Intent
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.view.WindowManager
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** JS bridge for RideGuardService. */
class RideGuardModule : Module() {
  private val ctx: Context get() = appContext.reactContext ?: throw CodedException("ERR_NO_CONTEXT", "App not ready.", null)
  private fun service(action: String? = null) = Intent(ctx, RideGuardService::class.java).also { if (action != null) it.action = action }

  override fun definition() = ModuleDefinition {
    Name("RideGuard")
    Events("onLean", "onCrash")

    OnCreate { RideGuardState.listener = { name, body -> sendEvent(name, body) } }
    OnDestroy { RideGuardState.listener = null }

    // Starts the service, or hands a running one new settings.
    Function("start") { config: Map<String, Any?> ->
      RideGuardState.save(ctx, GuardConfig.fromMap(config))
      ContextCompat.startForegroundService(ctx, service())
    }
    Function("stop") {
      RideGuardState.clear(ctx)
      ctx.stopService(service())
      RideGuardState.maxLeanL = 0
      RideGuardState.maxLeanR = 0
      RideGuardState.crash = mapOf("phase" to "idle")
    }
    Function("sendNow") { ctx.startService(service(RideGuardService.ACTION_SEND)) }
    Function("cancel") { ctx.startService(service(RideGuardService.ACTION_CANCEL)) }
    Function("test") { ContextCompat.startForegroundService(ctx, service(RideGuardService.ACTION_TEST)) }
    Function("testSms") { ContextCompat.startForegroundService(ctx, service(RideGuardService.ACTION_TEST_SMS)) }
    Function("status") {
      mapOf("crash" to RideGuardState.crash, "lean" to RideGuardState.lean, "maxLeanL" to RideGuardState.maxLeanL, "maxLeanR" to RideGuardState.maxLeanR)
    }
    Function("appClosed") { RideGuardState.closed(ctx) }
    Function("setClosed") { on: Boolean -> RideGuardState.setClosed(ctx, on) }
    Function("logPath") { RideGuardService.logFile(ctx).takeIf { it.exists() }?.absolutePath }

    // Average gravity over ~20 samples, for calibration with the bike upright.
    AsyncFunction("gravity") { promise: Promise ->
      val sm = ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager
      val sensor = sm.getDefaultSensor(Sensor.TYPE_GRAVITY) ?: sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
      if (sensor == null) {
        promise.reject(CodedException("ERR_NO_SENSOR", "Motion sensor not found.", null))
      } else {
        val sum = DoubleArray(3)
        var n = 0
        sm.registerListener(object : SensorEventListener {
          override fun onSensorChanged(e: SensorEvent) {
            for (i in 0..2) sum[i] += e.values[i].toDouble()
            if (++n == 20) { sm.unregisterListener(this); promise.resolve(sum.map { it / n }) }
          }
          override fun onAccuracyChanged(s: Sensor?, a: Int) {}
        }, sensor, SensorManager.SENSOR_DELAY_GAME)
      }
    }

    // During a ride the app shows over the lock screen, like a navigation app; unlocking is not needed to see the map.
    Function("setShowWhenLocked") { on: Boolean ->
      appContext.currentActivity?.let { a ->
        a.runOnUiThread {
          if (Build.VERSION.SDK_INT >= 27) a.setShowWhenLocked(on)
          else @Suppress("DEPRECATION") if (on) a.window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED) else a.window.clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
        }
      }
    }
  }
}
