import React, { useState, useRef, useEffect, useCallback } from 'react'
import { TextField, InputAdornment, IconButton } from '@mui/material'
import SearchIcon from '@mui/icons-material/Search'
import ClearIcon from '@mui/icons-material/Clear'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import { useNavigate } from 'react-router-dom'
import { unifiedSearch, getSongById, searchSongs } from '../../api/apiService'
import { useAudioPlayer } from '../../contexts/AudioPlayerContext'
import SongActions from '../ui/SongActions'
import '../styles/searchbar.css'

import { useAuth } from '../../contexts/AuthContext'
import { trackUserSearch } from '../../utils/userTracker'

export default function SearchBar() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [filterTab, setFilterTab] = useState('all') // 'all' | 'songs' | 'artists' | 'albums' | 'playlists'
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const debounceRef = useRef(null)
  const searchReqIdRef = useRef(0)
  const wrapRef = useRef(null)
  const { playSong } = useAudioPlayer()
  const { user } = useAuth()
  const navigate = useNavigate()

  // Close dropdown when clicking outside
  useEffect(() => {
    const handler = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => {
      document.removeEventListener('mousedown', handler)
      clearTimeout(debounceRef.current)
    }
  }, [])

  const doSearch = useCallback(async (q) => {
    const clean = q.trim()
    if (!clean) {
      setResults(null)
      setOpen(false)
      setLoading(false)
      return
    }
    const reqId = ++searchReqIdRef.current
    setLoading(true)
    setOpen(true)
    trackUserSearch(user?.id || user?._id || 'guest', clean)

    try {
      const data = await unifiedSearch(clean)
      if (reqId !== searchReqIdRef.current) return
      setResults(data)
    } catch (err) {
      if (reqId !== searchReqIdRef.current) return
      console.error('[SearchBar] error:', err)
      setResults({ songs: [], artists: [], albums: [], playlists: [] })
    } finally {
      if (reqId === searchReqIdRef.current) {
        setLoading(false)
      }
    }
  }, [user])

  const handleSongClick = async (song) => {
    setOpen(false)
    let playable = song
    if (!playable.src && song.id) {
      try {
        const fetched = await getSongById(song.id)
        if (fetched?.src) {
          playable = { ...song, ...fetched }
        } else {
          const searchRes = await searchSongs(`${song.title} ${song.artistName}`, 0, 5)
          const match = searchRes.results?.find(s => String(s.id) === String(song.id)) || searchRes.results?.[0]
          if (match?.src) playable = { ...song, ...match }
        }
      } catch (err) {
        console.error(err)
      }
    }
    if (playable.src) playSong(playable)
  }

  const handleChange = (e) => {
    const val = e.target.value
    setQuery(val)
    clearTimeout(debounceRef.current)
    if (!val.trim()) {
      searchReqIdRef.current++
      setResults(null)
      setOpen(false)
      setLoading(false)
      return
    }
    setLoading(true)
    setOpen(true)
    debounceRef.current = setTimeout(() => doSearch(val), 250)
  }

  const handleClear = () => {
    clearTimeout(debounceRef.current)
    searchReqIdRef.current++
    setQuery('')
    setResults(null)
    setFilterTab('all')
    setOpen(false)
    setLoading(false)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      setOpen(false)
      e.target?.blur?.()
      return
    }
    if (e.key === 'Enter' && query.trim()) {
      clearTimeout(debounceRef.current)
      e.target?.blur?.()
      navigate(`/songs?q=${encodeURIComponent(query.trim())}`)
      setOpen(false)
    }
  }

  const allSongs = results?.songs || []
  const allArtists = results?.artists || []
  const allAlbums = results?.albums || []
  const allPlaylists = results?.playlists || []

  const songs = filterTab === 'songs' ? allSongs.slice(0, 18) : allSongs.slice(0, 8)
  const artists = filterTab === 'artists' ? allArtists.slice(0, 8) : allArtists.slice(0, 4)
  const albums = filterTab === 'albums' ? allAlbums.slice(0, 8) : allAlbums.slice(0, 4)
  const playlists = filterTab === 'playlists' ? allPlaylists.slice(0, 6) : allPlaylists.slice(0, 3)

  const hasAny = allSongs.length > 0 || allArtists.length > 0 || allAlbums.length > 0 || allPlaylists.length > 0

  return (
    <div className="search-wrapper" ref={wrapRef}>
      <TextField
        variant="outlined"
        size="small"
        fullWidth
        placeholder="Search songs, artists, albums, playlists..."
        value={query}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onFocus={() => {
          if (query.trim() && (results || loading)) setOpen(true)
        }}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon sx={{ color: 'rgba(255,255,255,0.45)', fontSize: 20 }} />
            </InputAdornment>
          ),
          endAdornment: query ? (
            <InputAdornment position="end">
              <IconButton size="small" onClick={handleClear} sx={{ p: 0.5 }}>
                <ClearIcon sx={{ color: 'rgba(255,255,255,0.45)', fontSize: 16 }} />
              </IconButton>
            </InputAdornment>
          ) : null,
        }}
        sx={{
          '& .MuiOutlinedInput-root': {
            background: 'rgba(255,255,255,0.07)',
            borderRadius: '12px',
            color: 'white',
            '& fieldset': { borderColor: 'rgba(255,255,255,0.1)' },
            '&:hover fieldset': { borderColor: 'rgba(255,255,255,0.25)' },
            '&.Mui-focused fieldset': { borderColor: '#6c63ff' },
            transition: 'all 0.2s ease',
          },
          '& .MuiInputBase-input': {
            color: 'white',
            '&::placeholder': { color: 'rgba(255,255,255,0.38)', opacity: 1 },
          },
        }}
      />

      {/* Dropdown Results */}
      {open && (
        <div className="search-dropdown">
          {hasAny && (
            <div className="search-filter-bar">
              {[
                { key: 'all', label: 'All' },
                { key: 'songs', label: `Songs (${allSongs.length})` },
                { key: 'artists', label: `Artists (${allArtists.length})` },
                { key: 'albums', label: `Albums (${allAlbums.length})` },
                { key: 'playlists', label: `Playlists (${allPlaylists.length})` },
              ].map(tab => (
                <button
                  key={tab.key}
                  type="button"
                  className={`search-filter-pill ${filterTab === tab.key ? 'active' : ''}`}
                  onClick={() => setFilterTab(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {loading && !hasAny && (
            <div className="search-loading">Searching...</div>
          )}

          {!loading && !hasAny && (
            <div className="search-empty">No results found for "{query}"</div>
          )}

          {(filterTab === 'all' || filterTab === 'songs') && songs.length > 0 && (
            <div className="search-section">
              <div className="search-section-title">Songs</div>
              {songs.map((song, idx) => (
                <div
                  key={`s-${song.id}-${idx}`}
                  className="search-item"
                  onClick={() => handleSongClick(song)}
                >
                  <img
                    src={song.cover || ''}
                    alt={song.title}
                    className="search-item-img"
                    loading="lazy"
                    onError={e => { e.target.style.display = 'none' }}
                  />
                  <div className="search-item-info">
                    <div className="search-item-title">{song.title}</div>
                    <div className="search-item-sub">{song.artistName}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} onClick={(e) => e.stopPropagation()}>
                    <SongActions song={song} size="small" />
                    <PlayArrowIcon sx={{ color: '#6c63ff', fontSize: 20, flexShrink: 0 }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {(filterTab === 'all' || filterTab === 'artists') && artists.length > 0 && (
            <div className="search-section">
              <div className="search-section-title">Artists</div>
              {artists.map((a, idx) => (
                <div
                  key={`ar-${a.id}-${idx}`}
                  className="search-item"
                  onClick={() => { navigate(`/artist/${a.id}`); setOpen(false) }}
                >
                  <img
                    src={a.avatar || ''}
                    alt={a.name}
                    className="search-item-img search-item-img-round"
                    loading="lazy"
                    onError={e => { e.target.style.display = 'none' }}
                  />
                  <div className="search-item-info">
                    <div className="search-item-title">{a.name}</div>
                    <div className="search-item-sub">Artist</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {(filterTab === 'all' || filterTab === 'albums') && albums.length > 0 && (
            <div className="search-section">
              <div className="search-section-title">Albums</div>
              {albums.map((a, idx) => (
                <div
                  key={`al-${a.id}-${idx}`}
                  className="search-item"
                  onClick={() => { navigate(`/album/${a.id}`); setOpen(false) }}
                >
                  <img
                    src={a.cover || ''}
                    alt={a.title}
                    className="search-item-img"
                    loading="lazy"
                    onError={e => { e.target.style.display = 'none' }}
                  />
                  <div className="search-item-info">
                    <div className="search-item-title">{a.title}</div>
                    <div className="search-item-sub">{a.artist || a.year || 'Album'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {(filterTab === 'all' || filterTab === 'playlists') && playlists.length > 0 && (
            <div className="search-section">
              <div className="search-section-title">Playlists</div>
              {playlists.map((p, idx) => (
                <div
                  key={`pl-${p.id}-${idx}`}
                  className="search-item"
                  onClick={() => { navigate(`/saavn-playlist/${p.id}`); setOpen(false) }}
                >
                  <img
                    src={p.cover || ''}
                    alt={p.title}
                    className="search-item-img"
                    loading="lazy"
                    onError={e => { e.target.style.display = 'none' }}
                  />
                  <div className="search-item-info">
                    <div className="search-item-title">{p.title}</div>
                    <div className="search-item-sub">Playlist</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {query.trim() && (
            <div
              className="search-see-all"
              onClick={() => { navigate(`/songs?q=${encodeURIComponent(query.trim())}`); setOpen(false) }}
            >
              See all song results for "{query.trim()}" →
            </div>
          )}
        </div>
      )}
    </div>
  )
}
