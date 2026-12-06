import { createServer } from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { DEFAULT_CLIENT_ORIGIN, DEFAULT_SERVER_PORT } from '@yjgh/shared';

const port = Number(process.env.PORT ?? DEFAULT_SERVER_PORT);
const clientOrigin = process.env.CLIENT_ORIGIN ?? DEFAULT_CLIENT_ORIGIN;

const app = express();
app.use(cors({ origin: clientOrigin }));

app.get('/health', (_req, res) => {
  res.type('text/plain').send('ok');
});

const httpServer = createServer(app);

// Socket.io v4 sets no cookies by default (`cookie: false`), matching our zero-data stance.
const io = new Server(httpServer, {
  cors: { origin: clientOrigin },
});

io.on('connection', (socket) => {
  console.log(`[io] connected    ${socket.id}`);
  socket.on('disconnect', (reason) => {
    console.log(`[io] disconnected ${socket.id} (${reason})`);
  });
});

httpServer.listen(port, () => {
  console.log(`[server] listening on http://localhost:${port} (CORS: ${clientOrigin})`);
});
