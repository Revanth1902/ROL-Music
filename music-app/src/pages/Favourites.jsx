import React, { useEffect, useState, useCallback } from 'react';
import { Box, Typography, CircularProgress } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import ShuffleIcon from '@mui/icons-material/Shuffle';
import { useAuth } from '../contexts/AuthContext';
import { useAudioPlayer } from '../contexts/AudioPlayerContext';
import { useQueue } from '../contexts/QueueContext';
import { getLikedSongs } from '../api/authApi';
import SongListItem from '../components/common/SongListItem';
import '../components/styles/page.css';
import '../components/styles/detailPage.css';

export default function Favourites() {
  const { token, loginType, openAuthModal } = useAuth();
  const { playSong } = useAudioPlayer();
  const { playList } = useQueue();
  const [songs, setSongs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (loginType !== 'user') {
      openAuthModal('Login required to view your favourite songs');
      setLoading(false);
      return;
    }

    let isMounted = true;
    const load = async () => {
      try {
        const data = await getLikedSongs(token);
        if (!isMounted) return;
        const normalized = (data || []).map(item => {
          const s = item?.song || item;
          if (!s) return null;
          const resolvedId = s.sourceId || s.id || s._id;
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
          };
        }).filter(Boolean);
        setSongs(normalized);
      } catch (err) {
        console.warn('[Favourites] load failed:', err.message);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    load();
    return () => { isMounted = false; };
  }, [loginType, token, openAuthModal]);

  const handlePlayAll = useCallback(() => {
    if (!songs.length) return;
    playList(songs, null, false, playSong);
  }, [songs, playList, playSong]);

  const handleShuffle = useCallback(() => {
    if (!songs.length) return;
    playList(songs, null, true, playSong);
  }, [songs, playList, playSong]);

  if (loading) {
    return (
      <Box className="page-container" sx={{ display: 'flex', justifyContent: 'center', mt: 6 }}>
        <CircularProgress sx={{ color: '#6c63ff' }} />
      </Box>
    );
  }

  return (
    <Box className="page-container">
      <div className="page-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <Typography variant="h4" className="page-title">♡ Favourites</Typography>
          <Typography className="page-sub">Your liked songs</Typography>
        </div>

        {songs.length > 0 && (
          <div className="detail-action-buttons" style={{ marginTop: 0 }}>
            <button type="button" className="detail-play-all-btn" onClick={handlePlayAll}>
              <PlayArrowIcon /> Play All
            </button>
            <button type="button" className="detail-shuffle-btn" onClick={handleShuffle}>
              <ShuffleIcon /> Shuffle
            </button>
          </div>
        )}
      </div>

      {songs.length === 0 ? (
        <div className="page-empty">
          <div className="empty-icon">♡</div>
          <p>No liked songs yet.</p>
        </div>
      ) : (
        <div className="songs-list-container">
          {songs.map((song, index) => (
            <SongListItem
              key={song._id || song.id || `${song.title}-${index}`}
              song={song}
              index={index + 1}
              songList={songs}
            />
          ))}
        </div>
      )}
    </Box>
  );
}
