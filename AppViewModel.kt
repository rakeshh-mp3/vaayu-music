package com.sangeetsathi.app.ui.state

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.sangeetsathi.app.data.api.*
import com.sangeetsathi.app.data.local.OfflineDownloadManager
import com.sangeetsathi.app.data.local.PrefsManager
import com.sangeetsathi.app.party.PartySocketClient
import com.sangeetsathi.app.player.MusicController
import com.sangeetsathi.app.player.PlayerUiState
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch

data class AppUiState(
    val initialized: Boolean = false,
    val serverUrl: String = "",
    val healthStatus: String? = null,
    val healthLoading: Boolean = false,
    val token: String? = null,
    val user: UserDto? = null,
    val authLoading: Boolean = false,
    val isOfflineGuestMode: Boolean = false,
    val snackbar: String? = null,

    // Home & Catalog
    val homeLoading: Boolean = false,
    val home: HomeResponse = HomeResponse(),
    val allSongs: List<SongDto> = emptyList(),
    val searchQuery: String = "",
    val selectedCategoryId: String? = null,
    val searchResults: List<SongDto> = emptyList(),
    val searchLoading: Boolean = false,

    // Library
    val favorites: List<SongDto> = emptyList(),
    val recentSongs: List<SongDto> = emptyList(),
    val playlists: List<PlaylistDto> = emptyList(),
    val activePlaylistDetail: PlaylistDto? = null,
    val offlineSongs: List<OfflineSongEntry> = emptyList(),
    val downloadingIds: Set<String> = emptySet(),

    // Music Party Mode
    val partyRoom: PartyStateDto? = null,
    val partyConnected: Boolean = false,
    val partyLog: List<String> = emptyList(),
    val partyLoading: Boolean = false,

    // Admin Dashboard
    val adminLoading: Boolean = false,
    val adminStats: AdminStatsDto = AdminStatsDto(),
    val adminUsers: List<UserDto> = emptyList(),
    val adminPlaylists: List<PlaylistDto> = emptyList(),
    val adminAds: List<ManualAdDto> = emptyList(),
    val gdriveStatus: GDriveStatusDto = GDriveStatusDto(),
    val gdriveFolders: List<GDriveFolderDto> = emptyList(),
    val gdriveAuthUrl: String? = null,

    // Sheet toggles
    val showFullPlayer: Boolean = false,
    val addToPlaylistSong: SongDto? = null
)

class AppViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = PrefsManager(application)
    private val downloader = OfflineDownloadManager(application, prefs)

    private val _ui = MutableStateFlow(AppUiState())
    val ui: StateFlow<AppUiState> = _ui.asStateFlow()

    val musicController = MusicController(
        context = application,
        onTrackStarted = { song -> reportPlay(song) },
        onUserAction = { action, songId, pos -> broadcastPartyAction(action, songId, pos) }
    )

    val playerState: StateFlow<PlayerUiState> = musicController.state

    private var partySocket: PartySocketClient? = null
    private var searchJob: Job? = null

    init {
        viewModelScope.launch {
            prefs.offlineSongsFlow.collect { entries ->
                musicController.updateOfflineEntries(entries)
                _ui.update { it.copy(offlineSongs = entries) }
            }
        }
        viewModelScope.launch {
            val savedUrl = prefs.getServerUrl()
            ApiClient.setBaseUrl(savedUrl)
            val savedToken = prefs.tokenFlow.first()
            val savedUser = prefs.userFlow.first()
            ApiClient.setAuthToken(savedToken)
            _ui.update {
                it.copy(
                    initialized = true,
                    serverUrl = ApiClient.currentBaseUrl(),
                    token = savedToken,
                    user = savedUser
                )
            }
            if (!savedToken.isNullOrBlank()) {
                refreshAll()
            }
            checkServerHealth(savedUrl, silent = true)
        }
    }

    fun clearMessage() = _ui.update { it.copy(snackbar = null) }
    private fun showMessage(msg: String) = _ui.update { it.copy(snackbar = msg) }

    fun setFullPlayerVisible(visible: Boolean) = _ui.update { it.copy(showFullPlayer = visible) }
    fun setAddToPlaylistSong(song: SongDto?) = _ui.update { it.copy(addToPlaylistSong = song) }

    fun enterOfflineGuestMode() {
        _ui.update { it.copy(isOfflineGuestMode = true) }
    }

    fun saveServerUrl(url: String) {
        viewModelScope.launch {
            val normalized = ApiClient.normalizeBaseUrl(url).trimEnd('/')
            ApiClient.setBaseUrl(normalized)
            prefs.saveServerUrl(normalized)
            _ui.update { it.copy(serverUrl = normalized, healthStatus = null) }
            checkServerHealth(normalized, silent = false)
        }
    }

    fun checkServerHealth(url: String = _ui.value.serverUrl, silent: Boolean = false) {
        viewModelScope.launch {
            _ui.update { it.copy(healthLoading = true) }
            try {
                ApiClient.setBaseUrl(url)
                val res = ApiClient.service().health()
                val statusMsg = "Online • ${res.songs} tracks • ${res.activePartyRooms} live parties"
                _ui.update { it.copy(healthLoading = false, healthStatus = statusMsg, serverUrl = ApiClient.currentBaseUrl()) }
                if (!silent) showMessage("Connected to cloud backend!")
            } catch (e: Exception) {
                val msg = "Offline / unreachable: ${ApiClient.parseError(e)}"
                _ui.update { it.copy(healthLoading = false, healthStatus = msg) }
                if (!silent) showMessage(msg)
            }
        }
    }

    fun login(email: String, password: String) {
        viewModelScope.launch {
            _ui.update { it.copy(authLoading = true) }
            try {
                val res = ApiClient.service().login(mapOf("email" to email.trim(), "password" to password))
                ApiClient.setAuthToken(res.token)
                prefs.saveSession(res.token, res.user)
                _ui.update {
                    it.copy(
                        authLoading = false,
                        token = res.token,
                        user = res.user,
                        isOfflineGuestMode = false
                    )
                }
                showMessage("Welcome back, ${res.user.name}!")
                refreshAll()
            } catch (e: Exception) {
                _ui.update { it.copy(authLoading = false) }
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun register(name: String, email: String, password: String) {
        viewModelScope.launch {
            _ui.update { it.copy(authLoading = true) }
            try {
                val res = ApiClient.service().register(
                    mapOf("name" to name.trim(), "email" to email.trim(), "password" to password)
                )
                ApiClient.setAuthToken(res.token)
                prefs.saveSession(res.token, res.user)
                _ui.update {
                    it.copy(
                        authLoading = false,
                        token = res.token,
                        user = res.user,
                        isOfflineGuestMode = false
                    )
                }
                showMessage("Cloud account created for ${res.user.name}!")
                refreshAll()
            } catch (e: Exception) {
                _ui.update { it.copy(authLoading = false) }
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun updateProfileName(name: String) {
        viewModelScope.launch {
            try {
                val res = ApiClient.service().updateProfile(mapOf("name" to name.trim()))
                prefs.saveUser(res.user)
                _ui.update { it.copy(user = res.user) }
                showMessage("Profile synced to cloud")
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun logout() {
        viewModelScope.launch {
            leaveParty()
            ApiClient.setAuthToken(null)
            prefs.clearSession()
            _ui.update {
                it.copy(
                    token = null,
                    user = null,
                    isOfflineGuestMode = false,
                    favorites = emptyList(),
                    recentSongs = emptyList(),
                    playlists = emptyList(),
                    activePlaylistDetail = null,
                    showFullPlayer = false
                )
            }
        }
    }

    fun refreshAll() {
        viewModelScope.launch {
            _ui.update { it.copy(homeLoading = true) }
            try {
                val api = ApiClient.service()
                val home = api.home()
                val songs = api.songs().songs
                _ui.update {
                    it.copy(
                        home = home,
                        allSongs = songs,
                        searchResults = if (it.searchQuery.isBlank() && it.selectedCategoryId == null) songs else it.searchResults,
                        homeLoading = false
                    )
                }
            } catch (e: Exception) {
                _ui.update { it.copy(homeLoading = false) }
                showMessage("Cloud sync failed: ${ApiClient.parseError(e)}")
            }
        }
        refreshLibrary()
    }

    fun refreshLibrary() {
        if (_ui.value.token.isNullOrBlank()) return
        viewModelScope.launch {
            try {
                val api = ApiClient.service()
                val favs = api.favorites().songs
                val recent = api.recent().songs
                val pls = api.playlists().playlists
                _ui.update { it.copy(favorites = favs, recentSongs = recent, playlists = pls) }
            } catch (_: Exception) {
            }
        }
    }

    fun updateSearch(query: String, categoryId: String? = _ui.value.selectedCategoryId) {
        _ui.update { it.copy(searchQuery = query, selectedCategoryId = categoryId) }
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            delay(220L)
            _ui.update { it.copy(searchLoading = true) }
            try {
                val res = ApiClient.service().songs(
                    q = query.ifBlank { null },
                    category = categoryId
                )
                _ui.update { it.copy(searchResults = res.songs, searchLoading = false) }
            } catch (e: Exception) {
                // Fallback local filter if temporarily offline
                val filtered = _ui.value.allSongs.filter { s ->
                    val matchesQ = query.isBlank() || s.title.contains(query, true) ||
                        s.artist.contains(query, true) || s.album.contains(query, true)
                    val matchesC = categoryId == null || s.categoryId == categoryId
                    matchesQ && matchesC
                }
                _ui.update { it.copy(searchResults = filtered, searchLoading = false) }
            }
        }
    }

    fun playSong(song: SongDto, contextQueue: List<SongDto> = _ui.value.allSongs) {
        val queue = if (contextQueue.isNotEmpty() && contextQueue.any { it.id == song.id }) {
            contextQueue
        } else {
            listOf(song) + contextQueue.filterNot { it.id == song.id }
        }
        val idx = queue.indexOfFirst { it.id == song.id }.coerceAtLeast(0)
        musicController.playQueue(queue, startIndex = idx, autoPlay = true)
    }

    private fun reportPlay(song: SongDto) {
        if (_ui.value.token.isNullOrBlank()) return
        viewModelScope.launch {
            try {
                ApiClient.service().recordPlay(song.id)
                refreshLibrary()
            } catch (_: Exception) {
            }
        }
    }

    fun isFavorite(songId: String): Boolean {
        return _ui.value.favorites.any { it.id == songId }
    }

    fun toggleFavorite(song: SongDto) {
        if (_ui.value.token.isNullOrBlank()) {
            showMessage("Sign in to sync favourites across devices")
            return
        }
        viewModelScope.launch {
            try {
                val res = ApiClient.service().toggleFavorite(song.id)
                showMessage(if (res.isFavorite) "Added to Favourites" else "Removed from Favourites")
                refreshLibrary()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun isDownloaded(songId: String): Boolean = _ui.value.offlineSongs.any { it.song.id == songId }

    fun toggleDownload(song: SongDto) {
        if (isDownloaded(song.id)) {
            viewModelScope.launch {
                val updated = downloader.deleteDownload(song.id, _ui.value.offlineSongs)
                musicController.updateOfflineEntries(updated)
                showMessage("Removed offline copy of ${song.title}")
            }
            return
        }
        if (_ui.value.downloadingIds.contains(song.id)) return
        viewModelScope.launch {
            _ui.update { it.copy(downloadingIds = it.downloadingIds + song.id) }
            try {
                val updated = downloader.downloadSong(song, _ui.value.offlineSongs)
                musicController.updateOfflineEntries(updated)
                showMessage("Downloaded for offline playback: ${song.title}")
            } catch (e: Exception) {
                showMessage("Download failed: ${ApiClient.parseError(e)}")
            } finally {
                _ui.update { it.copy(downloadingIds = it.downloadingIds - song.id) }
            }
        }
    }

    fun createPlaylist(name: String, description: String) {
        viewModelScope.launch {
            try {
                ApiClient.service().createPlaylist(mapOf("name" to name.trim(), "description" to description.trim()))
                showMessage("Playlist \"$name\" created in cloud")
                refreshLibrary()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun openPlaylist(playlistId: String) {
        viewModelScope.launch {
            try {
                val res = ApiClient.service().getPlaylist(playlistId)
                _ui.update { it.copy(activePlaylistDetail = res.playlist) }
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun closePlaylistDetail() = _ui.update { it.copy(activePlaylistDetail = null) }

    fun addSongToPlaylist(playlistId: String, songId: String) {
        viewModelScope.launch {
            try {
                ApiClient.service().addSongToPlaylist(playlistId, mapOf("songId" to songId))
                _ui.update { it.copy(addToPlaylistSong = null) }
                showMessage("Added song to playlist")
                refreshLibrary()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun deletePlaylist(playlistId: String) {
        viewModelScope.launch {
            try {
                ApiClient.service().deletePlaylist(playlistId)
                _ui.update { it.copy(activePlaylistDetail = null) }
                showMessage("Playlist deleted")
                refreshLibrary()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun recordAdClick(adId: String) {
        viewModelScope.launch {
            try {
                ApiClient.service().recordAdClick(adId)
            } catch (_: Exception) {
            }
        }
    }

    // --- Music Party Mode ---
    fun createPartyRoom() {
        val token = _ui.value.token ?: run {
            showMessage("Sign in to host a Music Party")
            return
        }
        viewModelScope.launch {
            _ui.update { it.copy(partyLoading = true) }
            try {
                val current = playerState.value.currentSong ?: _ui.value.allSongs.firstOrNull()
                val queueIds = playerState.value.queue.ifEmpty { _ui.value.allSongs.take(10) }.map { it.id }
                val res = ApiClient.service().createParty(
                    mapOf("songId" to current?.id, "queueIds" to queueIds)
                )
                connectPartySocket(res.room.code, token, res.room)
            } catch (e: Exception) {
                _ui.update { it.copy(partyLoading = false) }
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun joinPartyRoom(code: String) {
        val token = _ui.value.token ?: run {
            showMessage("Sign in to join a Music Party")
            return
        }
        val clean = code.trim().uppercase()
        if (clean.length < 4) {
            showMessage("Enter a valid 6-character party code")
            return
        }
        viewModelScope.launch {
            _ui.update { it.copy(partyLoading = true) }
            try {
                val res = ApiClient.service().joinParty(mapOf("code" to clean))
                connectPartySocket(clean, token, res.room)
            } catch (e: Exception) {
                _ui.update { it.copy(partyLoading = false) }
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    private fun connectPartySocket(code: String, token: String, initialRoom: PartyStateDto) {
        partySocket?.disconnect()
        _ui.update {
            it.copy(
                partyRoom = initialRoom,
                partyLoading = false,
                partyLog = listOf("Joining room $code...")
            )
        }
        partySocket = PartySocketClient(
            onState = { state, action ->
                viewModelScope.launch {
                    _ui.update { it.copy(partyRoom = state, partyConnected = true) }
                    applyPartyPlaybackSync(state, action)
                }
            },
            onEvent = { msg ->
                viewModelScope.launch {
                    _ui.update { it.copy(partyLog = (listOf(msg) + it.partyLog).take(12)) }
                }
            },
            onError = { err ->
                viewModelScope.launch {
                    _ui.update {
                        it.copy(
                            partyConnected = false,
                            partyLog = (listOf("Error: $err") + it.partyLog).take(12)
                        )
                    }
                    showMessage(err)
                }
            },
            onClosed = {
                viewModelScope.launch {
                    _ui.update { it.copy(partyConnected = false) }
                }
            }
        ).also { it.connect(code, token) }
    }

    private fun applyPartyPlaybackSync(state: PartyStateDto, action: String?) {
        if (action == null) return
        val remoteSong = state.currentSong ?: return
        val localCurrent = playerState.value.currentSong

        when (action) {
            "snapshot", "track" -> {
                if (localCurrent?.id != remoteSong.id || action == "track") {
                    val queue = _ui.value.allSongs.takeIf { list -> list.any { it.id == remoteSong.id } }
                        ?: listOf(remoteSong)
                    val idx = queue.indexOfFirst { it.id == remoteSong.id }.coerceAtLeast(0)
                    musicController.playQueue(
                        songs = queue,
                        startIndex = idx,
                        startPositionMs = state.positionMs,
                        autoPlay = state.isPlaying,
                        fromPartySync = true
                    )
                } else {
                    musicController.setPlayingFromSync(state.isPlaying, state.positionMs)
                }
            }
            "play" -> {
                if (localCurrent?.id != remoteSong.id) {
                    musicController.playQueue(listOf(remoteSong), 0, state.positionMs, autoPlay = true, fromPartySync = true)
                } else {
                    musicController.setPlayingFromSync(true, state.positionMs)
                }
            }
            "pause" -> musicController.setPlayingFromSync(false, state.positionMs)
            "seek" -> musicController.seekTo(state.positionMs, fromPartySync = true)
        }
    }

    private fun broadcastPartyAction(action: String, songId: String?, positionMs: Long) {
        if (!_ui.value.partyConnected || partySocket == null) return
        when (action) {
            "play" -> partySocket?.sendPlay(songId, positionMs)
            "pause" -> partySocket?.sendPause(positionMs)
            "seek" -> partySocket?.sendSeek(positionMs)
            "track" -> if (songId != null) partySocket?.sendTrackChange(songId)
        }
    }

    fun leaveParty() {
        partySocket?.disconnect()
        partySocket = null
        _ui.update { it.copy(partyRoom = null, partyConnected = false, partyLog = emptyList()) }
    }

    // --- Admin Dashboard ---
    fun loadAdminDashboard() {
        if (_ui.value.user?.role != "admin") return
        viewModelScope.launch {
            _ui.update { it.copy(adminLoading = true) }
            try {
                val api = ApiClient.service()
                val stats = api.adminStats().stats
                val users = api.adminUsers().users
                val pls = api.adminPlaylists().playlists
                val ads = api.adminAds().ads
                val gd = api.gdriveStatus()
                val songs = api.songs().songs
                _ui.update {
                    it.copy(
                        adminLoading = false,
                        adminStats = stats,
                        adminUsers = users,
                        adminPlaylists = pls,
                        adminAds = ads,
                        gdriveStatus = gd,
                        allSongs = songs
                    )
                }
                if (gd.connected) {
                    loadGDriveFolders()
                }
            } catch (e: Exception) {
                _ui.update { it.copy(adminLoading = false) }
                showMessage("Admin load error: ${ApiClient.parseError(e)}")
            }
        }
    }

    fun toggleSongFeatured(song: SongDto) {
        viewModelScope.launch {
            try {
                ApiClient.service().adminUpdateSong(song.id, mapOf("isFeatured" to !song.isFeatured))
                showMessage(if (!song.isFeatured) "Marked Featured" else "Removed from Featured")
                loadAdminDashboard()
                refreshAll()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun deleteSongAdmin(songId: String) {
        viewModelScope.launch {
            try {
                ApiClient.service().adminDeleteSong(songId)
                showMessage("Track deleted from cloud")
                loadAdminDashboard()
                refreshAll()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun createCategoryAdmin(name: String, description: String) {
        viewModelScope.launch {
            try {
                ApiClient.service().adminCreateCategory(mapOf("name" to name.trim(), "description" to description.trim()))
                showMessage("Category \"$name\" added")
                refreshAll()
                loadAdminDashboard()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun toggleUserRole(user: UserDto) {
        viewModelScope.launch {
            try {
                val nextRole = if (user.role == "admin") "user" else "admin"
                ApiClient.service().adminUpdateUserRole(user.id, mapOf("role" to nextRole))
                showMessage("${user.name} role set to $nextRole")
                loadAdminDashboard()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun createAdAdmin(title: String, subtitle: String, ctaText: String, ctaUrl: String) {
        viewModelScope.launch {
            try {
                ApiClient.service().adminCreateAd(
                    mapOf(
                        "title" to title.trim(),
                        "subtitle" to subtitle.trim(),
                        "ctaText" to ctaText.ifBlank { "Explore" },
                        "ctaUrl" to ctaUrl.trim(),
                        "isActive" to true
                    )
                )
                showMessage("Manual ad banner created")
                loadAdminDashboard()
                refreshAll()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun toggleAdAdmin(ad: ManualAdDto) {
        viewModelScope.launch {
            try {
                ApiClient.service().adminToggleAd(ad.id, mapOf("isActive" to !ad.isActive))
                loadAdminDashboard()
                refreshAll()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun deleteAdAdmin(adId: String) {
        viewModelScope.launch {
            try {
                ApiClient.service().adminDeleteAd(adId)
                loadAdminDashboard()
                refreshAll()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun fetchGDriveAuthUrl() {
        viewModelScope.launch {
            try {
                val res = ApiClient.service().gdriveAuthUrl()
                _ui.update { it.copy(gdriveAuthUrl = res.authUrl) }
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun clearGDriveAuthUrl() = _ui.update { it.copy(gdriveAuthUrl = null) }

    fun loadGDriveFolders() {
        viewModelScope.launch {
            try {
                val res = ApiClient.service().gdriveFolders()
                _ui.update { it.copy(gdriveFolders = res.folders) }
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun syncGDriveFolder(folder: GDriveFolderDto, defaultCategoryId: String = "cat-hindi") {
        viewModelScope.launch {
            _ui.update { it.copy(adminLoading = true) }
            try {
                val res = ApiClient.service().gdriveSync(
                    mapOf("folderId" to folder.id, "folderName" to folder.name, "categoryId" to defaultCategoryId)
                )
                showMessage("Synced ${folder.name}: ${res.imported} imported, ${res.updated} updated")
                loadAdminDashboard()
                refreshAll()
            } catch (e: Exception) {
                _ui.update { it.copy(adminLoading = false) }
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    fun disconnectGDrive() {
        viewModelScope.launch {
            try {
                ApiClient.service().gdriveDisconnect()
                _ui.update { it.copy(gdriveFolders = emptyList()) }
                showMessage("Google Drive disconnected")
                loadAdminDashboard()
            } catch (e: Exception) {
                showMessage(ApiClient.parseError(e))
            }
        }
    }

    override fun onCleared() {
        partySocket?.disconnect()
        musicController.release()
        super.onCleared()
    }
}
