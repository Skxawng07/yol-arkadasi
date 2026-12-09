package expo.modules.rideguard

import android.Manifest
import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.speech.tts.TextToSpeech
import android.telephony.SmsManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.core.os.HandlerCompat
import java.io.BufferedWriter
import java.io.File
import java.io.FileWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt
import kotlin.math.sqrt

/**
 * Runs for the whole ride as a foreground service with a partial wake lock, so lean and crash detection keep
 * working with the screen off and even if the app's UI is gone. The alarm, countdown and SMS all happen here.
 */
class RideGuardService : Service(), SensorEventListener, LocationListener {
  companion object {
    const val ACTION_SEND = "expo.modules.rideguard.SEND"
    const val ACTION_CANCEL = "expo.modules.rideguard.CANCEL"
    const val ACTION_TEST = "expo.modules.rideguard.TEST"
    const val ACTION_TEST_SMS = "expo.modules.rideguard.TEST_SMS"
    private const val ACTION_SENT = "expo.modules.rideguard.SMS_SENT"
    private const val SMS_TRIES = 10
    private const val CH_RUN = "ride-guard"
    private const val CH_ALARM = "ride-guard-alarm"
    private const val ID_RUN = 4101
    private const val ID_ALARM = 4102
    fun logFile(ctx: Context) = File(ctx.filesDir, "ride-guard-log.csv")
  }

  private val handler = Handler(Looper.getMainLooper())
  private lateinit var sensors: SensorManager
  private lateinit var notes: NotificationManager
  private var wake: PowerManager.WakeLock? = null
  private var tts: TextToSpeech? = null
  private val en get() = config?.lang == "en"
  /** Text in the app language. */
  private fun t(tr: String, english: String) = if (en) english else tr
  private var config: GuardConfig? = null
  private var detector = CrashDetector()
  private var running = false
  private var hasGravitySensor = false
  private var alarmShown = false
  private var test = false
  private var gravity = doubleArrayOf(0.0, G, 0.0)
  private var spin = 0.0
  private var lean = 0.0
  private var kmh = 0.0
  private var lastLocation: Location? = null
  private var lastLeanEmit = 0L
  private var lastNag = 0L
  private var lastLog = 0L
  private var wakeAt = 0L
  private var ringtone: Ringtone? = null
  private var log: BufferedWriter? = null
  // Emergency SMS: the bookkeeping is in SmsTracker (unit tested); the service sends and keeps the timers.
  private var smsText = ""
  private var smsSpoke = false
  private val smsToken = Any()// tags every SMS timer, so cancelling removes them all
  private val sms = SmsTracker(SMS_TRIES,
    send = { n, attempt -> sendSms(n, attempt, smsText, test = false) },
    later = { ms, action -> HandlerCompat.postDelayed(handler, { action() }, smsToken, ms) },
    onRetry = { left ->
      report(t("SMS $left kişiye henüz gönderilemedi, sinyal olmayabilir. Yeniden deneniyor. Gerekirse 112’yi ara. Durdurmak için bildirimdeki İptal’e bas.",
        "The SMS has not reached $left contact(s) yet, maybe no signal. Trying again. Call 112 if needed. Press Cancel in the notification to stop."), retry = true, quiet = smsSpoke)
      smsSpoke = true// spoken once; later retries only update the screen and the notification
    },
    onDone = { reached, gaveUp ->
      handler.removeCallbacksAndMessages(smsToken)
      report(if (gaveUp == 0) t("Konumun SMS ile gönderildi ($reached kişi).", "Your location was texted ($reached contact(s)).")
        else t("SMS $reached kişiye gönderildi, $gaveUp kişiye $SMS_TRIES denemede gönderilemedi. 112’yi ara.", "The SMS reached $reached contact(s); $gaveUp could not be reached in $SMS_TRIES tries. Call 112."))
    })
  // A real test SMS, sent once to every contact and clearly marked as a test; no retries.
  private var testText = ""
  private val testSms = SmsTracker(1,
    send = { n, attempt -> sendSms(n, attempt, testText, test = true) },
    later = { ms, action -> HandlerCompat.postDelayed(handler, { action() }, smsToken, ms) },
    onRetry = {},
    onDone = { reached, failed ->
      report(if (failed == 0) t("Deneme SMS'i $reached kişiye gitti. Acil durumda mesajın bu kişilere ulaşır.", "The test SMS reached $reached contact(s). In an emergency your message reaches them.")
        else t("Deneme SMS'i $reached kişiye gitti, $failed kişiye gidemedi. Numaraları ve hattının SMS gönderebildiğini kontrol et.", "The test SMS reached $reached contact(s); $failed could not be reached. Check the numbers and that your line can send SMS."), wasTest = true)
    })
  private val retrying get() = sms.active
  private val smsResult = object : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
      val tracker = if (i.getBooleanExtra("test", false)) testSms else sms
      tracker.result(i.getStringExtra("n") ?: return, i.getIntExtra("attempt", -1), resultCode == Activity.RESULT_OK)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    sensors = getSystemService(SENSOR_SERVICE) as SensorManager
    notes = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= 26) {
      notes.createNotificationChannel(NotificationChannel(CH_RUN, t("Kaza algılama", "Crash detection"), NotificationManager.IMPORTANCE_LOW))
      notes.createNotificationChannel(NotificationChannel(CH_ALARM, t("Kaza alarmı", "Crash alarm"), NotificationManager.IMPORTANCE_HIGH).apply {
        enableVibration(true)
        vibrationPattern = longArrayOf(0, 800, 400, 800)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
      })
    }
    ContextCompat.registerReceiver(this, smsResult, IntentFilter(ACTION_SENT), ContextCompat.RECEIVER_NOT_EXPORTED)
    tts = TextToSpeech(this) { status -> if (status == TextToSpeech.SUCCESS) tts?.language = if (en) Locale.US else Locale("tr", "TR") }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // startForeground first, always: a service started with startForegroundService must call it even to stop.
    if (!running) startForegroundCompat()
    when (intent?.action) {
      ACTION_SEND -> if (detector.phase == Phase.ALERT) send(auto = false)
      ACTION_CANCEL -> cancel(null)
      ACTION_TEST -> if (ensureRunning()) { test = true; alert(System.currentTimeMillis(), forced = true) }
      ACTION_TEST_SMS -> if (ensureRunning()) sendTestSms()
      else -> ensureRunning()
    }
    // Not restarted by the system: closing the app ends the ride's sensing; reopening it starts it again.
    return START_NOT_STICKY
  }

  // Swiping the app away stops everything: sensing, GPS, a crash alarm and SMS retries (the user's choice).
  override fun onTaskRemoved(rootIntent: Intent?) {
    RideGuardState.setClosed(this, true)
    stopSelf()
    super.onTaskRemoved(rootIntent)
  }

  private fun startForegroundCompat() {
    val n = NotificationCompat.Builder(this, CH_RUN)
      .setSmallIcon(android.R.drawable.ic_menu_mylocation)
      .setContentTitle(t("Kaza algılama açık", "Crash detection on"))
      .setContentText(t("Ekran kapalıyken de yatış ve düşme izleniyor.", "Lean and falls are watched with the screen off too."))
      .setOngoing(true).setPriority(NotificationCompat.PRIORITY_LOW)
      .build()
    try {
      if (Build.VERSION.SDK_INT >= 29) startForeground(ID_RUN, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) else startForeground(ID_RUN, n)
    } catch (_: Exception) {
      // Location permission missing or started from the background: nothing we may run.
      stopSelf()
    }
  }

  private fun ensureRunning(): Boolean {
    val c = RideGuardState.load(this) ?: run { stopSelf(); return false }
    if (c.log != config?.log) openLog(c.log)
    config = c
    detector.autoSendMs = c.autoSendMs
    if (running) return true
    running = true
    wake = (getSystemService(POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "YolArkadasi:ride").apply {
      setReferenceCounted(false); acquire(14 * 60 * 60_000L)
    }
    wakeAt = System.currentTimeMillis()
    hasGravitySensor = sensors.getDefaultSensor(Sensor.TYPE_GRAVITY) != null
    for (type in listOf(Sensor.TYPE_ACCELEROMETER, Sensor.TYPE_GYROSCOPE, Sensor.TYPE_GRAVITY)) {
      sensors.getDefaultSensor(type)?.let { sensors.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME) }
    }
    try {
      (getSystemService(LOCATION_SERVICE) as LocationManager).requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, this, Looper.getMainLooper())
    } catch (_: Exception) {}
    handler.post(ticker)
    return true
  }

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    try { unregisterReceiver(smsResult) } catch (_: Exception) {}
    sensors.unregisterListener(this)
    try { (getSystemService(LOCATION_SERVICE) as LocationManager).removeUpdates(this) } catch (_: Exception) {}
    wake?.let { if (it.isHeld) it.release() }
    ringtone?.stop()
    tts?.shutdown()
    openLog(false)
    notes.cancel(ID_ALARM)
    RideGuardState.lean = null
    RideGuardState.crash = mapOf("phase" to "idle")// reopening the app must not bring back an alarm that was swiped away
    running = false
    super.onDestroy()
  }

  override fun onSensorChanged(e: SensorEvent) {
    val v = e.values
    when (e.sensor.type) {
      Sensor.TYPE_GRAVITY -> { gravity = doubleArrayOf(v[0].toDouble(), v[1].toDouble(), v[2].toDouble()); updateLean() }
      Sensor.TYPE_GYROSCOPE -> spin = sqrt((v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).toDouble())
      Sensor.TYPE_ACCELEROMETER -> {
        val now = System.currentTimeMillis()
        val acc = sqrt((v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).toDouble())
        if (!hasGravitySensor) { for (i in 0..2) gravity[i] = gravity[i] * 0.9 + v[i] * 0.1; updateLean() }
        if (config?.crash == true) handle(detector.onMotion(now, acc, spin, gravity.copyOf()), now)
        writeLog(now, acc)
      }
    }
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}

  override fun onLocationChanged(l: Location) {
    lastLocation = l
    if (l.hasSpeed()) kmh = l.speed * 3.6
    val now = System.currentTimeMillis()
    if (config?.crash == true) handle(detector.onLocation(now, kmh), now)
  }

  private fun updateLean() {
    val c = config ?: return
    val g0 = c.g0 ?: return
    lean = lean * 0.7 + leanAngle(g0, gravity, c.mount) * 0.3
    // Ride extremes only at riding speed and within what a road bike can do.
    if (kmh >= 15 && abs(lean) <= 65) {
      val v = abs(lean).roundToInt()
      if (lean >= 0) RideGuardState.maxLeanR = max(RideGuardState.maxLeanR, v) else RideGuardState.maxLeanL = max(RideGuardState.maxLeanL, v)
    }
    RideGuardState.lean = lean
    val now = System.currentTimeMillis()
    if (now - lastLeanEmit >= 200) {
      lastLeanEmit = now
      RideGuardState.emit("onLean", mapOf("lean" to lean, "maxLeanL" to RideGuardState.maxLeanL, "maxLeanR" to RideGuardState.maxLeanR))
    }
  }

  private val ticker = object : Runnable {
    override fun run() {
      val now = System.currentTimeMillis()
      // A ride can last days (overnight stays included): renew the 14 h wake lock every hour so sensing never lapses.
      if (now - wakeAt >= 60 * 60_000L) {
        wake?.acquire(14 * 60 * 60_000L); wakeAt = now
        if (log != null && logFile(this@RideGuardService).length() > 20_000_000L) openLog(true)
      }
      handle(detector.tick(now), now)
      if (detector.phase == Phase.ALERT) {
        RideGuardState.publishCrash(body("alert", now))
        // Repeat every minute so a rider lying nearby hears it.
        if (now - lastNag >= 60_000) nag(now)
      }
      handler.postDelayed(this, 1000)
    }
  }

  private fun handle(ev: CrashEvent?, now: Long) {
    when (ev) {
      CrashEvent.ALERT -> alert(now, forced = false)
      CrashEvent.AUTO_SEND -> send(auto = true)
      CrashEvent.CLEARED -> if (alarmShown) cancel(t("Sürüşe devam ettiğin için kaza uyarısı kapatıldı.", "Crash alert closed because you rode on."))
      null -> {}
    }
  }

  private fun body(phase: String, now: Long, result: String = "") = mapOf(
    "phase" to phase, "stillMs" to (now - detector.stillSince).toDouble(), "autoSendMs" to (config?.autoSendMs ?: 0L).toDouble(),
    "result" to result, "test" to test, "reason" to detector.reason,
  )

  private fun alert(now: Long, forced: Boolean) {
    if (forced) detector.forceAlert(now)
    alarmShown = true
    nag(now)
    RideGuardState.publishCrash(body("alert", now))
  }

  private fun pending(action: String, code: Int) = PendingIntent.getService(this, code, Intent(this, RideGuardService::class.java).setAction(action),
    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

  private fun openApp(): PendingIntent? = packageManager.getLaunchIntentForPackage(packageName)
    ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    ?.let { PendingIntent.getActivity(this, 1, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT) }

  private fun nag(now: Long) {
    lastNag = now
    val mins = (config?.autoSendMs ?: 300_000L) / 60_000
    val text = t("İyiysen İptal’e bas. $mins dk hareketsiz kalırsan acil kişilerine konumun gönderilir.", "If you are okay, press Cancel. If you stay still for $mins min, your location is sent to your emergency contacts.")
    val n = NotificationCompat.Builder(this, CH_ALARM)
      .setSmallIcon(android.R.drawable.ic_dialog_alert)
      .setContentTitle(if (test) t("Kaza uyarısı (deneme)", "Crash alert (test)") else t("Kaza algılandı", "Crash detected"))
      .setContentText(text).setStyle(NotificationCompat.BigTextStyle().bigText(text))
      .setPriority(NotificationCompat.PRIORITY_MAX).setCategory(NotificationCompat.CATEGORY_ALARM)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setOngoing(true)
      .addAction(0, t("Gönder", "Send"), pending(ACTION_SEND, 2))
      .addAction(0, t("İptal", "Cancel"), pending(ACTION_CANCEL, 3))
    // Full-screen intent opens the app over the lock screen where Android allows it; otherwise a heads-up alarm.
    openApp()?.let { n.setContentIntent(it).setFullScreenIntent(it, true) }
    notes.notify(ID_ALARM, n.build())
    ringtone?.stop()
    ringtone = RingtoneManager.getRingtone(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))?.apply {
      audioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
      play()
    }
    vibrate()
    handler.postDelayed({
      ringtone?.stop()
      speak(t("Kaza algılandı. İyiysen iptale bas. Hareketsiz kalırsan acil kişilerine konumun gönderilecek.", "Crash detected. If you are okay, press cancel. If you stay still, your location will be sent to your emergency contacts."))
    }, 7000)
  }

  @Suppress("DEPRECATION")
  private fun vibrate() {
    val v = getSystemService(VIBRATOR_SERVICE) as? Vibrator ?: return
    if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 800, 400, 800, 400, 800), -1)) else v.vibrate(2400)
  }

  // On the alarm stream, so it is heard with the ringer silenced.
  private fun speak(text: String) {
    tts?.language = if (en) Locale.US else Locale("tr", "TR")
    tts?.speak(text, TextToSpeech.QUEUE_FLUSH, Bundle().apply { putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, AudioManager.STREAM_ALARM) }, "ride-guard")
  }

  private fun where(): String {
    val l = lastLocation ?: try { (getSystemService(LOCATION_SERVICE) as LocationManager).getLastKnownLocation(LocationManager.GPS_PROVIDER) } catch (_: Exception) { null }
    return l?.let {
      String.format(Locale.US, t("Son konumum", "My last location") + ": https://maps.google.com/?q=%.6f,%.6f (%s)", it.latitude, it.longitude,
        SimpleDateFormat("HH:mm", Locale("tr", "TR")).format(Date(it.time)))
    } ?: t("Konum alınamadı.", "Location unavailable.")
  }

  private fun message(auto: Boolean): String {
    val where = where()
    config?.message?.trim()?.takeIf { it.isNotEmpty() }?.let { return "$it $where" }
    return t("Yol Arkadaşı ${if (auto) "otomatik " else ""}acil durum mesajı: Motosikletle kaza geçirmiş olabilirim. $where",
      "Yol Arkadaşı ${if (auto) "automatic " else ""}emergency message: I may have had a motorcycle crash. $where")
  }

  private fun send(auto: Boolean) {
    val c = config ?: return
    val text = message(auto)
    val wasTest = test
    detector.reset(); alarmShown = false; test = false
    ringtone?.stop()
    when {
      wasTest -> report(t("Deneme tamamlandı, SMS gönderilmedi. Gerçek bir kazada şu mesaj ${c.contacts.size} kişiye gidecekti: $text", "Test finished, no SMS sent. In a real crash this message would go to ${c.contacts.size} contact(s): $text"), wasTest = true)
      c.contacts.isEmpty() -> report(t("Acil kişi kayıtlı değil, mesaj gönderilemedi. Gerekirse 112’yi ara.", "No emergency contacts saved, the message could not be sent. Call 112 if needed."))
      checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED -> report(t("SMS izni yok, mesaj gönderilemedi. Gerekirse 112’yi ara.", "No SMS permission, the message could not be sent. Call 112 if needed."))
      else -> {
        smsText = text; smsSpoke = false
        RideGuardState.publishCrash(mapOf("phase" to "sending"))
        sms.start(c.contacts)
      }
    }
  }

  private fun sendTestSms() {
    val c = config ?: return
    when {
      c.contacts.isEmpty() -> report(t("Acil kişi kayıtlı değil, deneme SMS'i gönderilmedi.", "No emergency contacts saved, no test SMS sent."), wasTest = true)
      checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED -> report(t("SMS izni yok, deneme SMS'i gönderilmedi.", "No SMS permission, no test SMS sent."), wasTest = true)
      sms.active || testSms.active -> {}
      else -> {
        testText = t("Yol Arkadaşı DENEME mesajı: Kaza yok, her şey yolunda. Acil durumda konumum bu şekilde gelecek. ${where()}",
          "Yol Arkadaşı TEST message: No crash, all is well. In an emergency my location will come like this. ${where()}")
        testSms.start(c.contacts)
      }
    }
  }

  // Texts one contact; the phone reports each part through smsResult. Returns the number of parts, or null if it threw.
  @Suppress("DEPRECATION")
  private fun sendSms(n: String, attempt: Int, text: String, test: Boolean): Int? = try {
    val manager = if (Build.VERSION.SDK_INT >= 31) getSystemService(SmsManager::class.java) else SmsManager.getDefault()
    val parts = manager.divideMessage(text)
    // A request code per attempt (test ones apart): reusing one would overwrite the extras of an earlier attempt's unanswered parts.
    val sent = PendingIntent.getBroadcast(this, if (test) 1_000_000 + attempt else attempt, Intent(ACTION_SENT).setPackage(packageName).putExtra("n", n).putExtra("attempt", attempt).putExtra("test", test), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    manager.sendMultipartTextMessage(n, null, parts, ArrayList(List(parts.size) { sent }), null)
    parts.size
  } catch (_: Exception) { null }

  // The outcome as a notification, spoken, and on the app's alert screen.
  private fun report(result: String, wasTest: Boolean = false, retry: Boolean = false, quiet: Boolean = false) {
    val n = NotificationCompat.Builder(this, CH_ALARM)
      .setSmallIcon(android.R.drawable.ic_dialog_alert).setContentTitle(t("Acil durum mesajı", "Emergency message"))
      .setContentText(result).setStyle(NotificationCompat.BigTextStyle().bigText(result))
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setAutoCancel(!retry)
    if (retry) n.addAction(0, t("İptal", "Cancel"), pending(ACTION_CANCEL, 3))
    openApp()?.let { n.setContentIntent(it) }
    notes.notify(ID_ALARM, n.build())
    if (!quiet) speak(if (wasTest) t("Deneme tamamlandı.", "Test finished.") else result)
    RideGuardState.publishCrash(mapOf("phase" to "sent", "result" to result, "test" to wasTest, "retry" to retry))
  }

  private fun cancel(say: String?) {
    if (detector.phase == Phase.IDLE && !alarmShown && !retrying) return
    sms.cancel(); handler.removeCallbacksAndMessages(smsToken)
    detector.reset(); alarmShown = false; test = false
    ringtone?.stop(); tts?.stop()
    notes.cancel(ID_ALARM)
    if (say != null) speak(say)
    RideGuardState.publishCrash(mapOf("phase" to "idle"))
  }

  // Optional sensor log (10 Hz) to tune the thresholds on real rides.
  private fun openLog(on: Boolean) {
    try { log?.close() } catch (_: Exception) {}
    log = null
    if (!on) return
    val f = logFile(this)
    if (f.length() > 20_000_000L) f.delete()// ~12 h at 10 rows/s; checked at start and hourly, starts over instead of filling the phone
    val fresh = !f.exists()
    log = BufferedWriter(FileWriter(f, true)).also { if (fresh) it.write("zaman,hiz_kmh,ivme_ms2,donus_rads,egim_derece,yatis_derece,durum\n") }
  }

  private fun writeLog(now: Long, acc: Double) {
    val w = log ?: return
    if (now - lastLog < 100) return
    lastLog = now
    try {
      w.write(String.format(Locale.US, "%d,%.1f,%.2f,%.2f,%.1f,%.1f,%s\n", now, kmh, acc, spin, detector.tilt() ?: -1.0, lean, detector.phase.name))
    } catch (_: Exception) {}
  }
}
