import express from 'express'
import cors from 'cors'
import { WebSocketServer } from 'ws'
import http from 'http'

const PORT = process.env.PORT || 3001

const app = express()
app.use(cors())
app.use(express.json())

const server = http.createServer(app)
const wss = new WebSocketServer({ server })

// gameId -> { pieces: [...], clients: Set<WebSocket> }
const rooms = new Map()

function broadcast(gameId, data, except) {
  const room = rooms.get(gameId)
  if (!room) return
  const msg = JSON.stringify(data)
  for (const client of room.clients) {
    if (client.readyState === 1 && client !== except) {
      client.send(msg)
    }
  }
}

wss.on('connection', (ws) => {
  let gameId = null

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString())
      if (msg.type === 'join') {
        gameId = msg.gameId || 'default'
        if (!rooms.has(gameId)) rooms.set(gameId, { pieces: null, clients: new Set() })
        rooms.get(gameId).clients.add(ws)
        // Ask others for state, if any
        broadcast(gameId, { type: 'request_state', gameId }, ws)
      } else if (msg.type === 'state' && gameId) {
        rooms.get(gameId).pieces = msg.pieces
        broadcast(gameId, { type: 'state', gameId, pieces: msg.pieces }, ws)
      } else if (msg.type === 'move' && gameId) {
        broadcast(gameId, { type: 'move', gameId, move: msg.move }, ws)
      }
    } catch (e) {
      // ignore malformed
    }
  })

  ws.on('close', () => {
    if (gameId && rooms.has(gameId)) {
      rooms.get(gameId).clients.delete(ws)
      if (rooms.get(gameId).clients.size === 0) {
        rooms.delete(gameId)
      }
    }
  })
})

// HTTP routes
app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

app.get('/state/:gameId', (req, res) => {
  const gameId = req.params.gameId
  const room = rooms.get(gameId)
  res.json({ gameId, pieces: room?.pieces ?? null })
})

app.post('/state/:gameId', (req, res) => {
  const gameId = req.params.gameId
  const pieces = req.body?.pieces
  if (!rooms.has(gameId)) rooms.set(gameId, { pieces: null, clients: new Set() })
  rooms.get(gameId).pieces = pieces
  // notify subscribers
  broadcast(gameId, { type: 'state', gameId, pieces })
  res.json({ ok: true })
})

server.listen(PORT, () => {
  console.log(`HTTP listening on http://localhost:${PORT}`)
  console.log(`WS listening on ws://localhost:${PORT}`)
})
