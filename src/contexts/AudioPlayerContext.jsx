/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import { useQueue } from "./QueueContext";
import { useAuth } from "./AuthContext";
import { createSong, trackSongPlay } from "../api/authApi";
import { trackUserPlay } from "../utils/userTracker";

const AudioPlayerContext = createContext();

export const AudioPlayerProvider = ({ children }) => {
  const audioRef = useRef(null);
  if (!audioRef.current) {
    const a = new Audio();
    a.preload = "auto";
    audioRef.current = a;
  }

  const [current, setCurrent] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loop, setLoop] = useState(false);

  const { queue, setQueue, isAutoPlay, playedHistory, addPlayedId, historyQueue, setHistoryQueue, pushToHistory } = useQueue();
  const { user, loginType, token } = useAuth();

  // Compatibility states for Settings / FooterPlayer controls
  const [isKaraoke, setIsKaraoke] = useState(false);
  const [pannerVal, setPannerValState] = useState(0);
  const [crossfadeTime, setCrossfadeTime] = useState(2);
  const [effects, setEffects] = useState({ hall: false });
  const EQ_PRESETS = {
    Balanced: [0, 0, 0, 0, 0, 0, 0, 0, 0],
    Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0],
    Jazz: [0, 0, 2, 3, 2, 1, 0, 0, 0],
    "Bass Boost": [5, 4, 3, 1, 0, -1, -2, -2, -2],
    "Treble Boost": [-2, -2, -2, 0, 1, 2, 3, 4, 5],
    Rock: [4, 3, 2, 1, 0, 1, 2, 3, 4],
    Pop: [3, 2, 1, 0, 0, 1, 2, 3, 3],
    Classical: [-2, -1, 0, 1, 2, 1, 0, -1, -2],
    Acoustic: [0, 1, 2, 3, 2, 1, 0, 0, 0],
    "V-Shape": [5, 3, 0, 0, 0, 0, 0, 3, 5],
    Dance: [4, 3, 2, 1, 0, 1, 2, 3, 4],
    "Hip-Hop": [6, 4, 2, 0, 0, 0, 2, 4, 6],
    Electronic: [5, 4, 3, 1, 0, 1, 3, 4, 5],
    Vocal: [-1, 0, 1, 2, 3, 2, 1, 0, -1],
    Party: [5, 4, 3, 2, 1, 2, 3, 4, 5],
    "Large Hall": [0, 1, 2, 3, 3, 2, 1, 0, 0],
  };
  const [eqValues, setEqValues] = useState(EQ_PRESETS.Flat);

  const [volume, setVolumeState] = useState(() => {
    try {
      const saved = localStorage.getItem('rol_volume');
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) return Math.max(0, Math.min(1, parsed));
      }
    } catch {}
    return 1;
  });
  const [isMuted, setIsMuted] = useState(false);

  // Sync volume directly on native HTMLAudioElement
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  // Refs for race-free playback & single mount-time audio listeners
  const prefetchingRef = useRef(false);
  const playReqIdRef = useRef(0);
  const playStartedAtRef = useRef(0);
  const retriedIdsRef = useRef(new Set());
  const stallTimerRef = useRef(null);
  const isSwitchingTrackRef = useRef(false);

  const currentRef = useRef(current);
  const queueRef = useRef(queue);
  const loopRef = useRef(loop);
  const isAutoPlayRef = useRef(isAutoPlay);
  const playedHistoryRef = useRef(playedHistory);
  const playingRef = useRef(playing);
  const loginTypeRef = useRef(loginType);
  const tokenRef = useRef(token);
  const userRef = useRef(user);

  currentRef.current = current;
  queueRef.current = queue;
  loopRef.current = loop;
  isAutoPlayRef.current = isAutoPlay;
  playedHistoryRef.current = playedHistory;
  playingRef.current = playing;
  loginTypeRef.current = loginType;
  tokenRef.current = token;
  userRef.current = user;

  const clearStallTimer = () => {
    if (stallTimerRef.current) {
      clearTimeout(stallTimerRef.current);
      stallTimerRef.current = null;
    }
  };

  const prefetchRecommendationsIfNeeded = useCallback(async (targetSong, currentQueue) => {
    const qList = currentQueue ?? queueRef.current;
    if (!isAutoPlayRef.current || !targetSong || qList.length > 3 || prefetchingRef.current) return;

    prefetchingRef.current = true;
    try {
      const { getAutoplayRecommendations, getSongFingerprint } = await import('../api/apiService');
      const excluded = [...playedHistoryRef.current, targetSong.id, ...qList.map(s => s.id)];
      const recs = await getAutoplayRecommendations(targetSong, excluded, 20);
      if (recs && recs.length > 0) {
        setQueue(prev => {
          const existingIds = new Set(prev.map(s => String(s.id)));
          const existingFps = new Set(prev.map(s => getSongFingerprint(s)).filter(Boolean));
          if (targetSong.id) existingIds.add(String(targetSong.id));
          const targetFp = getSongFingerprint(targetSong);
          if (targetFp) existingFps.add(targetFp);

          const newItems = recs.filter(s => {
            const sId = String(s.id);
            const fp = getSongFingerprint(s);
            if (existingIds.has(sId) || (fp && existingFps.has(fp))) return false;
            existingIds.add(sId);
            if (fp) existingFps.add(fp);
            return true;
          });

          return [...prev, ...newItems];
        });
      }
    } catch (err) {
      console.warn('[prefetchRecommendations] error:', err.message);
    } finally {
      prefetchingRef.current = false;
    }
  }, [setQueue]);

  // Pre-fetch recommendations when playing song with small queue
  useEffect(() => {
    if (playing && current && isAutoPlay && queue.length <= 3) {
      prefetchRecommendationsIfNeeded(current, queue);
    }
  }, [current, queue, isAutoPlay, playing, prefetchRecommendationsIfNeeded]);

  const syncPlayback = useCallback(async (songToTrack) => {
    if (loginTypeRef.current !== 'user' || !songToTrack) return;
    const targetId = songToTrack.id || songToTrack.sourceId || songToTrack._id;
    if (!targetId) return;

    try {
      const payload = {
        sourceId: String(targetId),
        title: songToTrack.title || 'Untitled',
        artist: songToTrack.artistName || songToTrack.artist || 'Unknown Artist',
        album: songToTrack.album || '',
        albumCover: songToTrack.cover || songToTrack.albumCover || '',
        duration: Number(songToTrack.duration) || 0,
        genre: songToTrack.genre || '',
        audioUrl: songToTrack.src || songToTrack.audioUrl || '',
        releaseDate: songToTrack.year ? `${songToTrack.year}-01-01` : undefined,
      };

      await createSong(payload, tokenRef.current);
      await trackSongPlay(targetId, tokenRef.current);
    } catch (err) {
      console.warn('[playback] sync failed:', err.message);
    }
  }, []);

  // ── Pure Native Playback ("as it is") with Race & Stall Guards ──
  const playSong = useCallback(async (rawSong, shouldPushHistory = true, forceRefreshUrl = false) => {
    if (!rawSong) return;

    const reqId = ++playReqIdRef.current;
    clearStallTimer();

    const prevCurrent = currentRef.current;
    const nextId = rawSong.id || rawSong.sourceId || rawSong._id;
    if (shouldPushHistory && prevCurrent && prevCurrent.id && prevCurrent.id !== nextId) {
      pushToHistory(prevCurrent);
    }

    let song = rawSong;
    if (nextId) {
      addPlayedId(nextId);
      if (!song.id) song = { ...song, id: nextId };
    }

    if (!forceRefreshUrl) {
      retriedIdsRef.current.delete(String(song.id));
    }

    // Immediate UI responsiveness
    setCurrent(song);
    setAudioLoading(true);
    setProgress(0);
    setDuration(Number(song.duration) || 0);

    // Resolve stream URL if missing or forcing refresh after broken/expired link
    if ((!song.src || forceRefreshUrl) && song.id) {
      try {
        const { getSongById, searchSongs } = await import('../api/apiService');
        let playable = await getSongById(song.id);

        if (!playable?.src) {
          const result = await searchSongs(`${song.title || ''} ${song.artistName || ''}`.trim(), 0, 5);
          const match = result.results?.find(s => String(s.id) === String(song.id)) || result.results?.[0];
          if (match?.src) playable = match;
        }

        if (reqId !== playReqIdRef.current) return; // Superseded by newer click

        if (playable?.src) {
          song = { ...song, ...playable };
        }
      } catch (err) {
        console.error("[playSong] resolution failed:", err);
      }
    }

    if (reqId !== playReqIdRef.current) return;

    if (!song.src) {
      setAudioLoading(false);
      setPlaying(false);
      return;
    }

    const audio = audioRef.current;
    // Stop cleanly before swapping source so old timeupdate/ended/pause events cannot flicker UI
    isSwitchingTrackRef.current = true;
    try {
      audio.pause();
    } catch {}

    setCurrent(song);
    setProgress(0);
    setDuration(Number(song.duration) || 0);

    playStartedAtRef.current = Date.now();
    audio.volume = isMuted ? 0 : volume;
    audio.src = song.src;
    audio.load();
    isSwitchingTrackRef.current = false;

    // Watchdog: never get stuck endlessly buffering
    stallTimerRef.current = setTimeout(() => {
      if (reqId !== playReqIdRef.current) return;
      if (audio.readyState < 3 && playingRef.current) {
        const savedT = audio.currentTime || 0;
        try {
          audio.load();
          if (savedT > 0) audio.currentTime = savedT;
          audio.play().catch(() => {});
        } catch {}
      }
      setAudioLoading(false);
    }, 10000);

    try {
      await audio.play();
      if (reqId !== playReqIdRef.current) return;
      clearStallTimer();
      setPlaying(true);
      setAudioLoading(false);
      syncPlayback(song);
      trackUserPlay(userRef.current?.id || userRef.current?._id || 'guest', song);
    } catch (err) {
      if (reqId !== playReqIdRef.current) return;
      clearStallTimer();
      if (err.name === 'AbortError') {
        // Interrupted by a newer play request or load — ignore
        return;
      }
      console.warn("[playSong] play() failed:", err.message);
      setPlaying(false);
      setAudioLoading(false);
    }
  }, [addPlayedId, isMuted, pushToHistory, syncPlayback, volume]);

  const playSongRef = useRef(playSong);
  playSongRef.current = playSong;

  // ── Mount-once Native <audio> Event Listeners ──────────────
  useEffect(() => {
    const audio = audioRef.current;

    const advanceQueueOrAutoplay = async () => {
      const q = queueRef.current;
      const active = currentRef.current;

      if (q && q.length > 0) {
        const next = q[0];
        const remaining = q.slice(1);
        if (active) pushToHistory(active);
        setQueue(remaining);
        playSongRef.current(next, false);
        if (remaining.length <= 3 && isAutoPlayRef.current) {
          prefetchRecommendationsIfNeeded(next, remaining);
        }
      } else if (isAutoPlayRef.current && active) {
        pushToHistory(active);
        setAudioLoading(true);
        try {
          const { getAutoplayRecommendations } = await import('../api/apiService');
          const recs = await getAutoplayRecommendations(active, playedHistoryRef.current, 20);
          if (recs && recs.length > 0) {
            const next = recs[0];
            setQueue(recs.slice(1));
            playSongRef.current(next, false);
          } else {
            setPlaying(false);
            setAudioLoading(false);
          }
        } catch (err) {
          console.error('[Autoplay onEnd error]', err);
          setPlaying(false);
          setAudioLoading(false);
        }
      } else {
        setPlaying(false);
        setAudioLoading(false);
      }
    };

    const onTime = () => {
      if (!audio.seeking && Number.isFinite(audio.currentTime)) {
        setProgress(audio.currentTime);
      }
    };

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      } else if (currentRef.current?.duration) {
        setDuration(Number(currentRef.current.duration) || 0);
      }
    };

    const onWaiting = () => {
      if (audio.src) setAudioLoading(true);
    };

    const onPlaying = () => {
      clearStallTimer();
      setAudioLoading(false);
      setPlaying(true);
    };

    const onCanPlay = () => {
      clearStallTimer();
      setAudioLoading(false);
    };

    const onPause = () => {
      // Keep UI paused state accurate if OS/headphones paused it (ignore during track swaps)
      if (!audio.ended && !isSwitchingTrackRef.current && playReqIdRef.current > 0) {
        setPlaying(false);
      }
    };

    const onError = () => {
      clearStallTimer();
      const active = currentRef.current;
      if (!active) {
        setAudioLoading(false);
        setPlaying(false);
        return;
      }
      const sId = String(active.id || '');
      if (sId && !retriedIdsRef.current.has(sId)) {
        // Attempt one transparent stream URL refresh
        retriedIdsRef.current.add(sId);
        playSongRef.current(active, false, true);
        return;
      }
      setAudioLoading(false);
      setPlaying(false);
    };

    const onEnd = () => {
      clearStallTimer();
      const active = currentRef.current;

      // Guard against "1 nanosecond" premature ended misfire on corrupt/short stream
      const elapsedMs = Date.now() - playStartedAtRef.current;
      if (elapsedMs < 1200 && audio.currentTime < 1.5 && active?.id) {
        const sId = String(active.id);
        if (!retriedIdsRef.current.has(sId)) {
          retriedIdsRef.current.add(sId);
          playSongRef.current(active, false, true);
          return;
        }
        // Delay slightly so broken queues cannot rapid-fire skip in <1ms
        setTimeout(() => {
          advanceQueueOrAutoplay();
        }, 350);
        return;
      }

      if (loopRef.current) {
        playStartedAtRef.current = Date.now();
        audio.currentTime = 0;
        audio.play().catch(() => {});
        return;
      }

      advanceQueueOrAutoplay();
    };

    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("durationchange", onLoaded);
    audio.addEventListener("ended", onEnd);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("stalled", onWaiting);
    audio.addEventListener("canplay", onCanPlay);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("error", onError);

    return () => {
      clearStallTimer();
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("durationchange", onLoaded);
      audio.removeEventListener("ended", onEnd);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("stalled", onWaiting);
      audio.removeEventListener("canplay", onCanPlay);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("error", onError);
    };
  }, [prefetchRecommendationsIfNeeded, pushToHistory, setQueue]);

  // ── togglePlay ────────────────────────────────────────────
  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!current) return;

    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      try {
        if (!audio.src && current.src) {
          audio.src = current.src;
          audio.load();
        }
        await audio.play();
        setPlaying(true);
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error(err);
        }
      }
    }
  };

  const seek = (t) => {
    const audio = audioRef.current;
    const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : (duration || 0);
    if (!maxDur) return;
    const clamped = Math.max(0, Math.min(t, maxDur));
    audio.currentTime = clamped;
    setProgress(clamped);
  };

  const toggleLoop = () => setLoop(l => !l);

  const playPrevious = useCallback(() => {
    if (progress > 3) {
      seek(0);
      return;
    }
    if (historyQueue && historyQueue.length > 0) {
      const prevSong = historyQueue[historyQueue.length - 1];
      setHistoryQueue(h => h.slice(0, -1));
      if (current) {
        setQueue(q => [current, ...q.filter(s => s.id !== current.id)]);
      }
      playSong(prevSong, false);
    } else {
      seek(0);
    }
  }, [progress, historyQueue, current, setQueue, setHistoryQueue, playSong]);

  const playNext = useCallback(async () => {
    if (queue && queue.length > 0) {
      const next = queue[0];
      const remaining = queue.slice(1);
      if (current) {
        pushToHistory(current);
      }
      setQueue(remaining);
      playSong(next, false);
      if (remaining.length <= 3 && isAutoPlay) {
        prefetchRecommendationsIfNeeded(next, remaining);
      }
    } else if (isAutoPlay && current) {
      pushToHistory(current);
      setAudioLoading(true);
      try {
        const { getAutoplayRecommendations } = await import('../api/apiService');
        const recs = await getAutoplayRecommendations(current, playedHistory, 20);
        if (recs && recs.length > 0) {
          const next = recs[0];
          setQueue(recs.slice(1));
          playSong(next, false);
        } else {
          setAudioLoading(false);
        }
      } catch (err) {
        console.error('[playNext autoplay error]', err);
        setAudioLoading(false);
      }
    }
  }, [queue, current, isAutoPlay, playedHistory, pushToHistory, setQueue, playSong, prefetchRecommendationsIfNeeded]);

  // Backwards-compatible state setters (native playback stays clean & uncolored)
  const toggleKaraoke = () => setIsKaraoke(prev => !prev);
  const setPannerVal = (val) => setPannerValState(Math.max(-1, Math.min(1, val)));
  const setEqBand = (index, value) => {
    setEqValues(prev => {
      const updated = [...prev];
      updated[index] = value;
      return updated;
    });
  };
  const setEqPreset = (presetName) => {
    const preset = EQ_PRESETS[presetName];
    if (preset) setEqValues([...preset]);
  };
  const resetEQ = () => setEqPreset("Flat");
  const setHall = (enabled) => setEffects(prev => ({ ...prev, hall: enabled }));

  const setVolume = (val) => {
    const v = Math.max(0, Math.min(1, val));
    setVolumeState(v);
    try { localStorage.setItem('rol_volume', String(v)); } catch {}
    if (audioRef.current) audioRef.current.volume = isMuted ? 0 : v;
  };

  const toggleMute = () => {
    setIsMuted(prev => {
      const next = !prev;
      if (audioRef.current) audioRef.current.volume = next ? 0 : volume;
      return next;
    });
  };

  return (
    <AudioPlayerContext.Provider value={{
      audioRef, current, playing, audioLoading, playSong, togglePlay, progress, duration, seek,
      playPrevious, playNext, historyQueue,
      loop, toggleLoop, effects, setHall,
      eqValues, setEqBand, setEqPreset, resetEQ,
      volume, setVolume, isMuted, toggleMute,
      analyserNode: null,
      isKaraoke, toggleKaraoke,
      pannerVal, setPannerVal,
      crossfadeTime, setCrossfadeTime,
    }}>
      {children}
    </AudioPlayerContext.Provider>
  );
};

export const useAudioPlayer = () => useContext(AudioPlayerContext);
