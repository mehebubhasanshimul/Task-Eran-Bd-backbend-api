package com.cyberteamhelp.taskeearningbd

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * The Android app only needs this backend URL.
 * It must still store the returned access_token securely for authenticated requests.
 */
object BackendApi {
    private const val BASE_URL = "https://YOUR-VERCEL-PROJECT.vercel.app"

    data class AuthResult(val accessToken: String, val refreshToken: String)

    private suspend fun post(path: String, body: JSONObject, token: String? = null): JSONObject =
        withContext(Dispatchers.IO) {
            val c = URL("$BASE_URL$path").openConnection() as HttpURLConnection
            try {
                c.requestMethod = "POST"
                c.connectTimeout = 15000
                c.readTimeout = 15000
                c.doOutput = true
                c.setRequestProperty("Content-Type", "application/json")
                if (token != null) c.setRequestProperty("Authorization", "Bearer $token")
                c.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                val code = c.responseCode
                val stream = if (code in 200..299) c.inputStream else c.errorStream
                val raw = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val result = if (raw.isBlank()) JSONObject() else JSONObject(raw)
                if (code !in 200..299) error(result.optString("error", "HTTP $code"))
                result
            } finally { c.disconnect() }
        }

    suspend fun register(email: String, password: String, displayName: String): Result<AuthResult> =
        runCatching {
            val r = post("/api/auth/register", JSONObject()
                .put("email", email).put("password", password).put("display_name", displayName))
            AuthResult(r.getString("access_token"), r.optString("refresh_token"))
        }

    suspend fun login(email: String, password: String): Result<AuthResult> =
        runCatching {
            val r = post("/api/auth/login", JSONObject().put("email", email).put("password", password))
            AuthResult(r.getString("access_token"), r.optString("refresh_token"))
        }

    suspend fun notify(event: String, accessToken: String): Result<Unit> = runCatching {
        post("/api/notify", JSONObject().put("event", event), accessToken)
    }
}
