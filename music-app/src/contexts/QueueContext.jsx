/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useContext, useState, useCallback } from 'react'

const QueueContext = createContext()

const getTrackId = (s) => {
  if (!s) return ''
  return String(s.sourceId || s.id || s._id || '')
}

function shuffleArray(array) {
  const arr = [...array]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

export const QueueProvider = ({ children }) => {
  const [queue, setQueue] = useState([])
  const [originalQueue, setOriginalQueue] = useState([])
  const [isShuffle, setIsShuffle] = useState(false)
  const [isAutoPlay, setIsAutoPlay] = useState(() => localStorage.getItem('rol_autoplay') !== 'false')
  const [playedHistory, setPlayedHistory] = useState([])
  const [historyQueue, setHistoryQueue] = useState([])

  const pushToHistory = useCallback((song) => {
    if (!song) return
    const sId = getTrackId(song)
    if (!sId) return
    setHistoryQueue(prev => {
      if (prev.length > 0 && getTrackId(prev[prev.length - 1]) === sId) return prev
      return [...prev, song].slice(-60)
    })
  }, [])

  const toggleAutoPlay = useCallback(() => {
    setIsAutoPlay(prev => {
      const next = !prev
      localStorage.setItem('rol_autoplay', String(next))
      return next
    })
  }, [])

  const addPlayedId = useCallback((id) => {
    if (!id) return
    setPlayedHistory(prev => [String(id), ...prev.filter(item => item !== String(id))].slice(0, 200))
  }, [])

  const toggleShuffle = useCallback(() => {
    setIsShuffle(prev => {
      const nextShuffle = !prev
      if (nextShuffle) {
        setOriginalQueue([...queue])
        setQueue(shuffleArray(queue))
      } else {
        if (originalQueue.length > 0) {
          const activeIds = new Set(queue.map(getTrackId).filter(Boolean))
          const restored = originalQueue.filter(s => activeIds.has(getTrackId(s)))
          setQueue(restored.length > 0 ? restored : queue)
        }
      }
      return nextShuffle
    })
  }, [queue, originalQueue])

  const playList = useCallback((rawSongList, startSong = null, shuffleMode = false, playSongFn = null) => {
    if (!rawSongList || rawSongList.length === 0) return null

    // Deduplicate & normalize track IDs cleanly
    const seenIds = new Set()
    const songList = []
    for (const raw of rawSongList) {
      if (!raw) continue
      const s = raw.song || raw
      const sId = getTrackId(s)
      if (sId && seenIds.has(sId)) continue
      if (sId) seenIds.add(sId)
      songList.push(sId && !s.id ? { ...s, id: sId } : s)
    }

    if (songList.length === 0) return null

    let firstTrack = startSong
    const startId = getTrackId(firstTrack)
    let remaining = []

    if (shuffleMode) {
      setIsShuffle(true)
      const listCopy = [...songList]
      if (firstTrack && startId) {
        const remainingTrackList = listCopy.filter(s => getTrackId(s) !== startId)
        remaining = shuffleArray(remainingTrackList)
        setOriginalQueue(remainingTrackList)
      } else {
        const shuffled = shuffleArray(listCopy)
        firstTrack = shuffled[0]
        remaining = shuffled.slice(1)
        const fId = getTrackId(firstTrack)
        const idxInOrig = listCopy.findIndex(s => getTrackId(s) === fId)
        setOriginalQueue(idxInOrig >= 0 ? listCopy.filter((_, idx) => idx !== idxInOrig) : listCopy.slice(1))
      }
      setHistoryQueue([])
    } else {
      setIsShuffle(false)
      if (firstTrack && startId) {
        const idx = songList.findIndex(s => getTrackId(s) === startId)
        remaining = idx >= 0 ? songList.slice(idx + 1) : songList.filter(s => getTrackId(s) !== startId)
        setHistoryQueue(idx > 0 ? songList.slice(0, idx) : [])
      } else {
        firstTrack = songList[0]
        remaining = songList.slice(1)
        setHistoryQueue([])
      }
      setOriginalQueue(remaining)
    }

    setQueue(remaining)

    if (playSongFn && firstTrack) {
      playSongFn(firstTrack)
    }

    return firstTrack
  }, [])

  const addToQueue = (song) => {
    const sId = getTrackId(song)
    if (!song || !sId) return
    setQueue((q) => {
      if (q.some(s => getTrackId(s) === sId)) return q
      return [...q, song]
    })
    setOriginalQueue((q) => {
      if (q.some(s => getTrackId(s) === sId)) return q
      return [...q, song]
    })
  }

  const addNext = (song) => {
    const sId = getTrackId(song)
    if (!song || !sId) return
    setQueue((q) => [song, ...q.filter(s => getTrackId(s) !== sId)])
    setOriginalQueue((q) => [song, ...q.filter(s => getTrackId(s) !== sId)])
  }

  const removeFromQueue = (id) => {
    const target = String(id || '')
    setQueue((q) => q.filter(s => getTrackId(s) !== target && String(s.id || '') !== target))
    setOriginalQueue((q) => q.filter(s => getTrackId(s) !== target && String(s.id || '') !== target))
  }

  const clearQueue = () => {
    setQueue([])
    setOriginalQueue([])
  }

  const reorderQueue = (sourceIndex, destIndex) => {
    setQueue((q) => {
      const result = Array.from(q)
      const [removed] = result.splice(sourceIndex, 1)
      result.splice(destIndex, 0, removed)
      return result
    })
  }

  return (
    <QueueContext.Provider value={{
      queue,
      setQueue,
      isShuffle,
      setIsShuffle,
      toggleShuffle,
      isAutoPlay,
      setIsAutoPlay,
      toggleAutoPlay,
      playedHistory,
      addPlayedId,
      historyQueue,
      setHistoryQueue,
      pushToHistory,
      playList,
      addToQueue,
      removeFromQueue,
      addNext,
      clearQueue,
      reorderQueue
    }}>
      {children}
    </QueueContext.Provider>
  )
}

export const useQueue = () => useContext(QueueContext)
