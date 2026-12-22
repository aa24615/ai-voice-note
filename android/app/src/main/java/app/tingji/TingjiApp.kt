package app.tingji

import android.app.Application

class TingjiApp : Application() {
    lateinit var repository: AppRepository
        private set

    override fun onCreate() {
        super.onCreate()
        val catalog = assets.open("dialogue.json").bufferedReader().use { it.readText() }
        repository = AppRepository(filesDir, BuildConfig.OFFICIAL_SERVER_URL, catalog)
    }
}
