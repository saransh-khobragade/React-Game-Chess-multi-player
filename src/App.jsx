import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const FILES = ['a','b','c','d','e','f','g','h']
const RANKS = [8,7,6,5,4,3,2,1]

const initialPieces = () => {
  // place a few sample pieces to demonstrate multiplier scoring
  return [
    { id: 'wK', type: 'K', color: 'white', file: 'e', rank: 1 },
    { id: 'wQ', type: 'Q', color: 'white', file: 'd', rank: 1 },
    { id: 'wB', type: 'B', color: 'white', file: 'c', rank: 1 },
    { id: 'bK', type: 'K', color: 'black', file: 'e', rank: 8 },
    { id: 'bQ', type: 'Q', color: 'black', file: 'd', rank: 8 },
    { id: 'bB', type: 'B', color: 'black', file: 'c', rank: 8 },
  ]
}

const baseValue = { K: 0, Q: 9, R: 5, B: 3, N: 3, P: 1 }

function squareMultiplier(file, rank) {
  // simple multiplier model: center squares worth more
  const fileIndex = FILES.indexOf(file) // 0..7
  const rankIndex = RANKS.indexOf(rank) // 0..7
  const dx = Math.abs(3.5 - fileIndex)
  const dy = Math.abs(3.5 - rankIndex)
  const distance = Math.sqrt(dx * dx + dy * dy)
  const mult = 1 + (3.5 - distance) / 10 // ~1.0 to ~1.35
  return Number(mult.toFixed(2))
}

function pieceDisplay(piece) {
  const icons = { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙' }
  const blackIcons = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' }
  return piece.color === 'white' ? icons[piece.type] : blackIcons[piece.type]
}

function App() {
  const [pieces, setPieces] = useState(initialPieces)
  const [selectedId, setSelectedId] = useState(null)
  const [gameId, setGameId] = useState('default')
  const [isConnected, setIsConnected] = useState(false)
  const wsRef = useRef(null)

  const squares = useMemo(() => {
    return FILES.flatMap((file) => RANKS.map((rank) => ({ file, rank })))
  }, [])

  const pieceBySquare = useMemo(() => {
    const map = new Map()
    for (const p of pieces) {
      map.set(`${p.file}${p.rank}`, p)
    }
    return map
  }, [pieces])

  const totalWhite = useMemo(() => {
    return pieces
      .filter((p) => p.color === 'white')
      .reduce((sum, p) => sum + baseValue[p.type] * squareMultiplier(p.file, p.rank), 0)
      .toFixed(2)
  }, [pieces])

  const totalBlack = useMemo(() => {
    return pieces
      .filter((p) => p.color === 'black')
      .reduce((sum, p) => sum + baseValue[p.type] * squareMultiplier(p.file, p.rank), 0)
      .toFixed(2)
  }, [pieces])

  function onSquareClick(file, rank) {
    const key = `${file}${rank}`
    const piece = pieceBySquare.get(key)
    if (selectedId) {
      // move selected piece here (no legality, simple drop)
      setPieces((prev) => prev.map((p) => (p.id === selectedId ? { ...p, file, rank } : p)))
      // broadcast move
      sendWs({ type: 'move', gameId, move: { id: selectedId, file, rank } })
      setSelectedId(null)
      return
    }
    if (piece) setSelectedId(piece.id)
  }

  // HTML5 Drag and Drop
  function onPieceDragStart(e, piece) {
    e.dataTransfer.setData('text/plain', piece.id)
    // Improve drag image positioning
    if (e.dataTransfer.setDragImage) {
      const crt = document.createElement('div')
      crt.style.position = 'absolute'
      crt.style.top = '-99999px'
      crt.style.fontSize = '36px'
      crt.textContent = pieceDisplay(piece)
      document.body.appendChild(crt)
      e.dataTransfer.setDragImage(crt, 18, 18)
      setTimeout(() => document.body.removeChild(crt), 0)
    }
  }

  function onSquareDragOver(e) {
    e.preventDefault()
  }

  function onSquareDrop(e, file, rank) {
    e.preventDefault()
    const id = e.dataTransfer.getData('text/plain')
    if (!id) return
    setPieces((prev) => prev.map((p) => (p.id === id ? { ...p, file, rank } : p)))
    sendWs({ type: 'move', gameId, move: { id, file, rank } })
    setSelectedId(null)
  }

  // WebSocket client
  function connectWs(currentGameId) {
    try {
      if (wsRef.current) {
        wsRef.current.close()
      }
      const ws = new WebSocket(import.meta.env.VITE_WS_URL || 'ws://localhost:3001')
      wsRef.current = ws
      ws.onopen = () => {
        setIsConnected(true)
        ws.send(JSON.stringify({ type: 'join', gameId: currentGameId }))
      }
      ws.onclose = () => setIsConnected(false)
      ws.onerror = () => setIsConnected(false)
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          if (msg.type === 'request_state' && msg.gameId === currentGameId) {
            ws.send(
              JSON.stringify({ type: 'state', gameId: currentGameId, pieces })
            )
          } else if (msg.type === 'state' && msg.gameId === currentGameId) {
            setPieces(msg.pieces)
          } else if (msg.type === 'move' && msg.gameId === currentGameId) {
            const { id, file, rank } = msg.move
            setPieces((prev) => prev.map((p) => (p.id === id ? { ...p, file, rank } : p)))
          }
        } catch {}
      }
    } catch {}
  }

  function sendWs(obj) {
    const ws = wsRef.current
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj))
    }
  }

  useEffect(() => {
    connectWs(gameId)
    return () => {
      if (wsRef.current) wsRef.current.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function onChangeGameId(e) {
    setGameId(e.target.value)
  }

  function reconnect() {
    connectWs(gameId)
  }

  function clearBoard() {
    setPieces([])
  }

  function resetBoard() {
    setPieces(initialPieces())
    setSelectedId(null)
  }

  return (
    <div className="game">
      <h1>Chess Multiplier</h1>
      <div className="panel">
        <div className="status"><strong>White score:</strong> {totalWhite}</div>
        <div className="status"><strong>Black score:</strong> {totalBlack}</div>
      </div>
      <div className="panel" style={{ marginTop: 8 }}>
        <input
          aria-label="Game ID"
          placeholder="Game ID"
          value={gameId}
          onChange={onChangeGameId}
          style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #444', background: 'transparent', color: 'inherit' }}
        />
        <button className="btn" onClick={reconnect}>{isConnected ? 'Reconnect' : 'Connect'}</button>
      </div>
      <div className="board board-chess" role="grid" aria-label="Chess board">
        {squares.map(({ file, rank }) => {
          const isDark = (FILES.indexOf(file) + RANKS.indexOf(rank)) % 2 === 1
          const key = `${file}${rank}`
          const piece = pieceBySquare.get(key)
          const selected = piece && selectedId === piece.id
          return (
            <button
              key={key}
              className={`square ${isDark ? 'dark' : 'light'} ${selected ? 'selected' : ''}`}
              onClick={() => onSquareClick(file, rank)}
              onDragOver={onSquareDragOver}
              onDrop={(e) => onSquareDrop(e, file, rank)}
              aria-label={`Square ${file}${rank}`}
            >
              {piece && (
                <span
                  className={`piece ${piece.color}`}
                  draggable
                  onDragStart={(e) => onPieceDragStart(e, piece)}
                >
                  {pieceDisplay(piece)}
                </span>
              )}
              <span className="mult">x{squareMultiplier(file, rank)}</span>
            </button>
          )
        })}
      </div>
      <div className="controls">
        <button className="btn" onClick={resetBoard}>Reset</button>
        <button className="btn secondary" onClick={clearBoard}>Clear</button>
      </div>
    </div>
  )
}

export default App
