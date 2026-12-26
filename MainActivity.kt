package com.sangeetsathi.app

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.sangeetsathi.app.ui.components.FullPlayerOverlay
import com.sangeetsathi.app.ui.components.MiniPlayerBar
import com.sangeetsathi.app.ui.screens.*
import com.sangeetsathi.app.ui.state.AppViewModel
import com.sangeetsathi.app.ui.theme.SangeetSathiTheme
import com.sangeetsathi.app.ui.theme.SsColors

private enum class AppRoute(val label: String, val icon: ImageVector) {
    HOME("Home", Icons.Rounded.Home),
    SEARCH("Search", Icons.Rounded.Search),
    LIBRARY("Library", Icons.Rounded.LibraryMusic),
    PROFILE("Profile", Icons.Rounded.Person)
}

class MainActivity : ComponentActivity() {

    private var openPartyFromDeepLink by mutableStateOf(false)

    private val notifPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* Media3 playback works regardless; notification shows when granted */ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        checkNotificationPermission()
        handleDeepLink(intent)

        setContent {
            SangeetSathiTheme {
                val vm: AppViewModel = viewModel()
                val ui by vm.ui.collectAsStateWithLifecycle()
                val player by vm.playerState.collectAsStateWithLifecycle()
                val snackbarHostState = remember { SnackbarHostState() }

                var currentRoute by remember { mutableStateOf(AppRoute.HOME) }
                var showParty by remember { mutableStateOf(false) }
                var showAdmin by remember { mutableStateOf(false) }

                LaunchedEffect(openPartyFromDeepLink) {
                    if (openPartyFromDeepLink) {
                        showParty = true
                        openPartyFromDeepLink = false
                    }
                }

                LaunchedEffect(ui.snackbar) {
                    val msg = ui.snackbar ?: return@LaunchedEffect
                    snackbarHostState.showSnackbar(msg, duration = SnackbarDuration.Short)
                    vm.clearMessage()
                }

                if (!ui.initialized) {
                    Box(
                        modifier = Modifier.fillMaxSize().background(SsColors.Black),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = SsColors.ElectricCyan)
                    }
                    return@SangeetSathiTheme
                }

                val isAuthenticated = !ui.token.isNullOrBlank() || ui.isOfflineGuestMode

                Scaffold(
                    containerColor = SsColors.Background,
                    snackbarHost = {
                        SnackbarHost(snackbarHostState) { data ->
                            Snackbar(
                                snackbarData = data,
                                containerColor = SsColors.SurfaceElevated,
                                contentColor = SsColors.TextPrimary
                            )
                        }
                    },
                    bottomBar = {
                        if (isAuthenticated && !showParty && !showAdmin) {
                            Column(modifier = Modifier.background(SsColors.Background)) {
                                if (player.currentSong != null) {
                                    MiniPlayerBar(
                                        playerState = player,
                                        partyActive = ui.partyConnected,
                                        onExpand = { vm.setFullPlayerVisible(true) },
                                        onTogglePlay = { vm.musicController.togglePlayPause() },
                                        onNext = { vm.musicController.next() }
                                    )
                                }
                                NavigationBar(
                                    containerColor = SsColors.Surface,
                                    tonalElevation = 0.dp
                                ) {
                                    AppRoute.entries.forEach { route ->
                                        val selected = currentRoute == route
                                        NavigationBarItem(
                                            selected = selected,
                                            onClick = { currentRoute = route },
                                            icon = { Icon(route.icon, contentDescription = route.label) },
                                            label = { Text(route.label, fontSize = 11.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium) },
                                            colors = NavigationBarItemDefaults.colors(
                                                selectedIconColor = SsColors.ElectricCyan,
                                                selectedTextColor = SsColors.ElectricCyan,
                                                unselectedIconColor = SsColors.TextMuted,
                                                unselectedTextColor = SsColors.TextMuted,
                                                indicatorColor = SsColors.ElectricBlue.copy(alpha = 0.16f)
                                            )
                                        )
                                    }
                                }
                            }
                        }
                    }
                ) { innerPadding ->
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(innerPadding)
                    ) {
                        when {
                            !isAuthenticated -> AuthScreen(
                                ui = ui,
                                onLogin = vm::login,
                                onRegister = vm::register,
                                onSaveServerUrl = vm::saveServerUrl,
                                onCheckHealth = { vm.checkServerHealth(it, false) },
                                onEnterOffline = {
                                    vm.enterOfflineGuestMode()
                                    currentRoute = AppRoute.LIBRARY
                                }
                            )
                            showAdmin -> AdminScreen(
                                ui = ui,
                                onBack = { showAdmin = false },
                                onRefresh = vm::loadAdminDashboard,
                                onToggleFeatured = vm::toggleSongFeatured,
                                onDeleteSong = vm::deleteSongAdmin,
                                onCreateCategory = vm::createCategoryAdmin,
                                onToggleUserRole = vm::toggleUserRole,
                                onCreateAd = vm::createAdAdmin,
                                onToggleAd = vm::toggleAdAdmin,
                                onDeleteAd = vm::deleteAdAdmin,
                                onConnectGDrive = vm::fetchGDriveAuthUrl,
                                onClearGDriveUrl = vm::clearGDriveAuthUrl,
                                onRefreshGDriveFolders = vm::loadGDriveFolders,
                                onSyncGDriveFolder = { vm.syncGDriveFolder(it) },
                                onDisconnectGDrive = vm::disconnectGDrive
                            )
                            showParty -> PartyModeScreen(
                                ui = ui,
                                player = player,
                                onBack = { showParty = false },
                                onCreateRoom = vm::createPartyRoom,
                                onJoinRoom = vm::joinPartyRoom,
                                onLeaveRoom = vm::leaveParty,
                                onPlaySongSynced = { song -> vm.playSong(song, ui.allSongs) },
                                onTogglePlay = { vm.musicController.togglePlayPause() }
                            )
                            else -> when (currentRoute) {
                                AppRoute.HOME -> HomeScreen(
                                    ui = ui,
                                    player = player,
                                    onRefresh = vm::refreshAll,
                                    onPlaySong = vm::playSong,
                                    onToggleFavorite = vm::toggleFavorite,
                                    onToggleDownload = vm::toggleDownload,
                                    onAddToPlaylist = { vm.setAddToPlaylistSong(it) },
                                    onSelectCategory = { cat ->
                                        vm.updateSearch("", cat.id)
                                        currentRoute = AppRoute.SEARCH
                                    },
                                    onOpenParty = { showParty = true },
                                    onAdClick = { vm.recordAdClick(it.id) }
                                )
                                AppRoute.SEARCH -> SearchScreen(
                                    ui = ui,
                                    player = player,
                                    onQueryChange = vm::updateSearch,
                                    onPlaySong = vm::playSong,
                                    onToggleFavorite = vm::toggleFavorite,
                                    onToggleDownload = vm::toggleDownload,
                                    onAddToPlaylist = { vm.setAddToPlaylistSong(it) }
                                )
                                AppRoute.LIBRARY -> LibraryScreen(
                                    ui = ui,
                                    player = player,
                                    onPlaySong = vm::playSong,
                                    onToggleFavorite = vm::toggleFavorite,
                                    onToggleDownload = vm::toggleDownload,
                                    onAddToPlaylist = { vm.setAddToPlaylistSong(it) },
                                    onCreatePlaylist = vm::createPlaylist,
                                    onOpenPlaylist = vm::openPlaylist,
                                    onClosePlaylist = vm::closePlaylistDetail,
                                    onDeletePlaylist = vm::deletePlaylist
                                )
                                AppRoute.PROFILE -> ProfileScreen(
                                    ui = ui,
                                    onUpdateName = vm::updateProfileName,
                                    onSaveServerUrl = vm::saveServerUrl,
                                    onCheckHealth = { vm.checkServerHealth(it, false) },
                                    onOpenParty = { showParty = true },
                                    onOpenAdmin = {
                                        showAdmin = true
                                        vm.loadAdminDashboard()
                                    },
                                    onLogout = {
                                        showAdmin = false
                                        showParty = false
                                        vm.logout()
                                    }
                                )
                            }
                        }
                    }
                }

                // Full-screen Music Player animated overlay
                AnimatedVisibility(
                    visible = ui.showFullPlayer && player.currentSong != null,
                    enter = slideInVertically { it },
                    exit = slideOutVertically { it }
                ) {
                    val current = player.currentSong
                    FullPlayerOverlay(
                        state = player,
                        isFavorite = current?.let { vm.isFavorite(it.id) } ?: false,
                        isDownloaded = current?.let { vm.isDownloaded(it.id) } ?: false,
                        isDownloading = current?.let { ui.downloadingIds.contains(it.id) } ?: false,
                        partyRoomCode = ui.partyRoom?.code,
                        onDismiss = { vm.setFullPlayerVisible(false) },
                        onTogglePlay = { vm.musicController.togglePlayPause() },
                        onNext = { vm.musicController.next() },
                        onPrevious = { vm.musicController.previous() },
                        onSeek = { vm.musicController.seekTo(it) },
                        onToggleShuffle = { vm.musicController.toggleShuffle() },
                        onCycleRepeat = { vm.musicController.cycleRepeatMode() },
                        onToggleFavorite = vm::toggleFavorite,
                        onToggleDownload = vm::toggleDownload,
                        onAddToPlaylist = { vm.setAddToPlaylistSong(it) },
                        onSelectQueueItem = { idx ->
                            val song = player.queue.getOrNull(idx) ?: return@FullPlayerOverlay
                            vm.playSong(song, player.queue)
                        },
                        onRemoveQueueItem = { vm.musicController.removeFromQueue(it) },
                        onOpenParty = { showParty = true }
                    )
                }

                // Add to Playlist Modal Dialog
                ui.addToPlaylistSong?.let { targetSong ->
                    val editable = ui.playlists.filter { it.userId == ui.user?.id || ui.user?.role == "admin" }
                    AlertDialog(
                        onDismissRequest = { vm.setAddToPlaylistSong(null) },
                        containerColor = SsColors.Surface,
                        title = { Text("Add to Playlist", color = SsColors.TextPrimary, fontWeight = FontWeight.Bold) },
                        text = {
                            if (editable.isEmpty()) {
                                Text("Create a playlist in Library first.", color = SsColors.TextSecondary)
                            } else {
                                LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.heightIn(max = 260.dp)) {
                                    items(editable) { pl ->
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .background(SsColors.SurfaceElevated, RoundedCornerShape(10.dp))
                                                .clickable { vm.addSongToPlaylist(pl.id, targetSong.id) }
                                                .padding(12.dp),
                                            verticalAlignment = Alignment.CenterVertically
                                        ) {
                                            Icon(Icons.Rounded.QueueMusic, null, tint = SsColors.ElectricCyan)
                                            Spacer(Modifier.width(10.dp))
                                            Text(pl.name, color = SsColors.TextPrimary, fontWeight = FontWeight.SemiBold)
                                        }
                                    }
                                }
                            }
                        },
                        confirmButton = {
                            TextButton(onClick = { vm.setAddToPlaylistSong(null) }) { Text("Close", color = SsColors.ElectricCyan) }
                        }
                    )
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleDeepLink(intent)
    }

    private fun handleDeepLink(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme == "sangeetsathi" && data.host == "party") {
            openPartyFromDeepLink = true
        }
    }

    private fun checkNotificationPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                notifPermLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }
}
