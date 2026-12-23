package app.tingji.ui

import androidx.compose.runtime.Composable
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import app.tingji.AppRepository

@Composable
fun TingjiNav(repository: AppRepository) {
    val navController = rememberNavController()
    NavHost(navController = navController, startDestination = "notes") {
        composable("notes") {
            NotesScreen(
                repository = repository,
                onOpen = { id -> navController.navigate("detail/$id?auto=0") },
                onRecord = { navController.navigate("record") },
                onImported = { id -> navController.navigate("detail/$id?auto=1") },
                onSettings = { navController.navigate("settings") },
            )
        }
        composable("record") {
            RecordScreen(
                onDone = { id ->
                    navController.navigate("detail/$id?auto=0") {
                        popUpTo("record") { inclusive = true }
                    }
                },
                onBack = { navController.popBackStack() },
            )
        }
        composable(
            route = "detail/{id}?auto={auto}",
            arguments = listOf(
                navArgument("id") { type = NavType.StringType },
                navArgument("auto") {
                    type = NavType.StringType
                    defaultValue = "0"
                },
            ),
        ) { entry ->
            DetailScreen(
                repository = repository,
                noteId = entry.arguments?.getString("id").orEmpty(),
                autoTranscribe = entry.arguments?.getString("auto") == "1",
                onBack = { navController.popBackStack() },
            )
        }
        composable("settings") {
            SettingsScreen(
                repository = repository,
                onBack = { navController.popBackStack() },
                onLogin = { navController.navigate("login") },
                onRegister = { navController.navigate("register") },
            )
        }
        for (route in listOf("login", "register")) {
            composable(route) {
                AuthScreen(
                    repository = repository,
                    registering = route == "register",
                    onBack = { navController.popBackStack() },
                    onSwitch = {
                        navController.navigate(if (route == "login") "register" else "login") {
                            popUpTo("settings")
                        }
                    },
                )
            }
        }
    }
}
