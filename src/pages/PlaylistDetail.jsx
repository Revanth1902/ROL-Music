import React, { useEffect, useState, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Box, Typography, Skeleton, Divider } from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import ShuffleIcon from '@mui/icons-material/Shuffle'
import LockIcon from '@mui/icons-material/Lock'
import PublicIcon from '@mui/icons-material/Public'
import { getPlaylistDetails } from '../api/authApi'
import { getAllPlaylistSongs } from '../api/apiService'
import { useAudioPlayer } from '../contexts/AudioPlayerContext'
import { useQueue } from '../contexts/QueueContext'
import { useAuth } from '../contexts/AuthContext'
import SongListItem from '../components/common/SongListItem'
import '../components/styles/detailPage.css'

function normalizePlaylistSong(item) {
    const s = item?.song || item
    if (!s) return null
    const resolvedId = s.sourceId || s.id || s._id
    return {
        ...s,
        id: resolvedId,
        sourceId: resolvedId,
        title: s.title || s.name || 'Untitled',
        artistName: s.artistName || s.artist || 'Unknown Artist',
        artist: s.artist || s.artistName || 'Unknown Artist',
        cover: s.cover || s.albumCover || '',
        albumCover: s.albumCover || s.cover || '',
        src: s.src || s.audioUrl || '',
        audioUrl: s.audioUrl || s.src || '',
        duration: Number(s.duration) || 0,
        album: s.album || '',
    }
}

export default function PlaylistDetail() {
    const { id } = useParams()
    const navigate = useNavigate()
    const [playlist, setPlaylist] = useState(null)
    const { loginType, token } = useAuth()
    const [loading, setLoading] = useState(true)
    const { playSong } = useAudioPlayer()
    const { playList } = useQueue()
    const [scrolled, setScrolled] = useState(false)

    useEffect(() => {
        const mc = document.querySelector('.main-content')
        if (!mc) return

        let ticking = false;
        const handleScroll = () => {
            if (!ticking) {
                window.requestAnimationFrame(() => {
                    setScrolled(mc.scrollTop > 50)
                    ticking = false;
                });
                ticking = true;
            }
        }
        mc.addEventListener('scroll', handleScroll, { passive: true })
        handleScroll()
        return () => mc.removeEventListener('scroll', handleScroll)
    }, [])

    useEffect(() => {
        if (!id) return
        let isMounted = true
        setLoading(true)

        const loadPlaylist = async () => {
            try {
                // Backend user playlists have 24-char hex Mongo ObjectIds; JioSaavn playlists are numeric IDs
                const isMongoId = /^[a-f0-9]{24}$/i.test(id)
                let data = null

                if (loginType === 'user' && isMongoId) {
                    data = await getPlaylistDetails(id, token).catch(() => null)
                }

                if (!data) {
                    // Try public JioSaavn catalog playlist fallback
                    data = await getAllPlaylistSongs(id).catch(() => null)
                }

                if (!data && loginType === 'user' && !isMongoId) {
                    data = await getPlaylistDetails(id, token).catch(() => null)
                }

                if (!isMounted) return

                if (data) {
                    const normalizedSongs = (data.songs || []).map(normalizePlaylistSong).filter(Boolean)
                    const resolvedCover = data.cover || data.albumCover || normalizedSongs[0]?.cover || ''
                    setPlaylist({
                        ...data,
                        title: data.playlistName || data.title || 'Untitled Playlist',
                        cover: resolvedCover,
                        songs: normalizedSongs,
                    })
                } else {
                    setPlaylist(null)
                }
            } catch (err) {
                console.warn('[PlaylistDetail] load error:', err.message)
                if (isMounted) setPlaylist(null)
            } finally {
                if (isMounted) setLoading(false)
            }
        }

        loadPlaylist()
        return () => { isMounted = false }
    }, [id, loginType, token])

    const playAll = useCallback(() => {
        if (!playlist?.songs?.length) return
        playList(playlist.songs, null, false, playSong)
    }, [playlist, playList, playSong])

    const playShuffled = useCallback(() => {
        if (!playlist?.songs?.length) return
        playList(playlist.songs, null, true, playSong)
    }, [playlist, playList, playSong])

    if (loading) return (
        <Box className="detail-page">
            <div className="detail-hero detail-hero-skeleton">
                <Skeleton variant="rectangular" width={200} height={200} sx={{ borderRadius: '12px', bgcolor: 'rgba(255,255,255,0.08)' }} />
                <Box sx={{ flex: 1 }}>
                    <Skeleton variant="text" width="60%" height={40} sx={{ bgcolor: 'rgba(255,255,255,0.08)' }} />
                    <Skeleton variant="text" width="40%" sx={{ bgcolor: 'rgba(255,255,255,0.06)' }} />
                    <Skeleton variant="text" width="30%" sx={{ bgcolor: 'rgba(255,255,255,0.05)' }} />
                </Box>
            </div>
            {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} variant="rectangular" height={56} sx={{ borderRadius: '8px', mb: 1, bgcolor: 'rgba(255,255,255,0.06)' }} />
            ))}
        </Box>
    )

    if (!playlist) return (
        <Box className="detail-page detail-empty">
            <Typography>Playlist not found.</Typography>
        </Box>
    )

    return (
        <Box className="detail-page">
            <button className="detail-back-btn" onClick={() => navigate(-1)}>
                <ArrowBackIcon fontSize="small" /> Back
            </button>

            {/* Hero */}
            <div className={`detail-hero ${scrolled ? 'scrolled' : ''}`}>
                <img
                    src={playlist.cover}
                    alt={playlist.title}
                    className="detail-cover"
                    onError={e => { e.target.src = `https://ui-avatars.com/api/?name=${encodeURIComponent((playlist.title || 'P').substring(0, 2))}&background=1a1040&color=a78bfa&size=200` }}
                />
                <div className="detail-meta">
                    <span className="detail-type-badge">Playlist</span>
                    <h1 className="detail-title">{playlist.title}</h1>
                    {playlist.privacy && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: '6px 0 10px' }}>
                            {(playlist.privacy || 'private').toLowerCase() === 'private' ? (
                                <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    padding: '3px 10px',
                                    borderRadius: 8,
                                    background: 'rgba(239, 68, 68, 0.14)',
                                    border: '1px solid rgba(239, 68, 68, 0.35)',
                                    color: '#f87171',
                                    fontSize: '0.75rem',
                                    fontWeight: 700
                                }}>
                                    <LockIcon sx={{ fontSize: '0.85rem', color: '#ef4444' }} /> Private Playlist
                                </span>
                            ) : (
                                <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    padding: '3px 10px',
                                    borderRadius: 8,
                                    background: 'rgba(34, 197, 94, 0.14)',
                                    border: '1px solid rgba(34, 197, 94, 0.35)',
                                    color: '#4ade80',
                                    fontSize: '0.75rem',
                                    fontWeight: 700
                                }}>
                                    <PublicIcon sx={{ fontSize: '0.85rem', color: '#22c55e' }} /> Public Playlist
                                </span>
                            )}
                        </div>
                    )}
                    {playlist.description && (
                        <p className="detail-sub" style={{ maxWidth: 400, fontSize: '0.82rem', opacity: 0.7, whiteSpace: 'pre-line' }}>
                            {playlist.description}
                        </p>
                    )}
                    <div className="detail-action-buttons">
                        <button type="button" className="detail-play-all-btn" onClick={playAll} disabled={!playlist.songs.length}>
                            <PlayArrowIcon /> Play All
                        </button>
                        <button type="button" className="detail-shuffle-btn" onClick={playShuffled} disabled={!playlist.songs.length}>
                            <ShuffleIcon /> Shuffle
                        </button>
                    </div>
                </div>
            </div>

            <Divider sx={{ borderColor: 'rgba(255,255,255,0.08)', my: 2 }} />

            <div className="detail-song-list">
                {playlist.songs.length === 0 ? (
                    <Typography sx={{ color: 'rgba(255,255,255,0.45)', py: 4, textAlign: 'center' }}>
                        This playlist has no songs yet.
                    </Typography>
                ) : (
                    playlist.songs.map((song, idx) => (
                        <SongListItem key={`${song.id}-${idx}`} song={song} index={idx + 1} songList={playlist.songs} />
                    ))
                )}
            </div>
        </Box>
    )
}
