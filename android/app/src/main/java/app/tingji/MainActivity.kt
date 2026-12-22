package app.tingji

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import app.tingji.ui.TingjiNav
import app.tingji.ui.TingjiTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val paper = android.graphics.Color.parseColor("#F6F4EF")
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.light(paper, paper),
            navigationBarStyle = SystemBarStyle.light(paper, android.graphics.Color.parseColor("#1C1915")),
        )
        val repository = (application as TingjiApp).repository
        setContent {
            TingjiTheme {
                TingjiNav(repository)
            }
        }
    }
}
