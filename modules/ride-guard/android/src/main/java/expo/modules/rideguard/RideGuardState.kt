package expo.modules.rideguard

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Settings sent from the app, kept in SharedPreferences so a restarted service (START_STICKY) still has them. */
data class GuardConfig(
  val contacts: List<String>,
  val mount: String,
  val g0: DoubleArray?,
  val crash: Boolean,
  val log: Boolean,
  val autoSendMs: Long,
  /** App language, "tr" or "en", for notifications, speech and the emergency SMS. */
  val lang: String = "tr",
  /** The rider's own emergency text; blank means the default. The location is always appended. */
  val message: String = "",
) {
  fun toJson(): String = JSONObject()
    .put("contacts", JSONArray(contacts)).put("mount", mount).put("crash", crash).put("log", log).put("autoSendMs", autoSendMs).put("lang", lang).put("message", message)
    .put("g0", g0?.let { JSONArray(it.toList()) }).toString()

  companion object {
    fun fromMap(m: Map<String, Any?>) = GuardConfig(
      contacts = (m["contacts"] as? List<*>)?.mapNotNull { it as? String } ?: emptyList(),
      mount = m["mount"] as? String ?: "bar",
      g0 = (m["g0"] as? List<*>)?.mapNotNull { (it as? Number)?.toDouble() }?.takeIf { it.size == 3 }?.toDoubleArray(),
      crash = m["crash"] as? Boolean ?: true,
      log = m["log"] as? Boolean ?: false,
      autoSendMs = (m["autoSendMs"] as? Number)?.toLong() ?: 5 * 60_000L,
      lang = m["lang"] as? String ?: "tr",
      message = m["message"] as? String ?: "",
    )

    fun fromJson(s: String): GuardConfig {
      val o = JSONObject(s)
      val c = o.optJSONArray("contacts")
      val g = o.optJSONArray("g0")
      return GuardConfig(
        contacts = (0 until (c?.length() ?: 0)).map { c!!.getString(it) },
        mount = o.optString("mount", "bar"),
        g0 = g?.takeIf { it.length() == 3 }?.let { a -> DoubleArray(3) { a.getDouble(it) } },
        crash = o.optBoolean("crash", true),
        log = o.optBoolean("log", false),
        autoSendMs = o.optLong("autoSendMs", 5 * 60_000L),
        lang = o.optString("lang", "tr"),
        message = o.optString("message", ""),
      )
    }
  }
}

/** Shared between the service and the JS bridge (same process). */
object RideGuardState {
  private const val PREFS = "ride-guard"
  var listener: ((String, Map<String, Any?>) -> Unit)? = null
  @Volatile var crash: Map<String, Any?> = mapOf("phase" to "idle")
  @Volatile var lean: Double? = null
  @Volatile var maxLeanL = 0
  @Volatile var maxLeanR = 0

  fun emit(name: String, body: Map<String, Any?>) { try { listener?.invoke(name, body) } catch (_: Throwable) {} }
  fun publishCrash(body: Map<String, Any?>) { crash = body; emit("onCrash", body) }

  fun save(ctx: Context, c: GuardConfig) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("config", c.toJson()).apply()
  fun load(ctx: Context): GuardConfig? = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("config", null)?.let { runCatching { GuardConfig.fromJson(it) }.getOrNull() }
  // Set when the app is swiped away, so the background GPS task can switch itself off.
  fun setClosed(ctx: Context, on: Boolean) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("closed", on).apply()
  fun closed(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("closed", false)
  fun clear(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove("config").apply()
}
