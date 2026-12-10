const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// European Roulette Wheel Order
const WHEEL_NUMBERS = [
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26
];

const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

function getNumberColor(num) {
  if (num === 0) return 'green';
  return RED_NUMBERS.has(num) ? 'red' : 'black';
}

// Game State
let gameState = {
  phase: 'BETTING', // 'BETTING' | 'SPINNING' | 'RESULT'
  timeLeft: 20,
  winningNumber: null,
  history: [14, 0, 23, 8, 32, 19, 4, 21, 2, 25],
  players: {} // socketId -> { id, name, chips, bets: { betKey: amount } }
};

const BETTING_DURATION = 20;
const SPIN_DURATION = 6;
const RESULT_DURATION = 5;

function calculatePayout(num, bets) {
  let totalWin = 0;
  const color = getNumberColor(num);

  for (const [key, amount] of Object.entries(bets)) {
    if (amount <= 0) continue;

    // Straight up number: "num_17"
    if (key.startsWith('num_')) {
      const target = parseInt(key.split('_')[1], 10);
      if (target === num) {
        totalWin += amount * 36; // 35:1 + original bet
      }
    } else if (num !== 0) {
      // Outside bets lose on 0
      if (key === 'red' && color === 'red') totalWin += amount * 2;
      else if (key === 'black' && color === 'black') totalWin += amount * 2;
      else if (key === 'even' && num % 2 === 0) totalWin += amount * 2;
      else if (key === 'odd' && num % 2 === 1) totalWin += amount * 2;
      else if (key === 'low' && num >= 1 && num <= 18) totalWin += amount * 2;
      else if (key === 'high' && num >= 19 && num <= 36) totalWin += amount * 2;
      else if (key === 'dozen_1' && num >= 1 && num <= 12) totalWin += amount * 3;
      else if (key === 'dozen_2' && num >= 13 && num <= 24) totalWin += amount * 3;
      else if (key === 'dozen_3' && num >= 25 && num <= 36) totalWin += amount * 3;
      else if (key === 'col_1' && num % 3 === 1) totalWin += amount * 3;
      else if (key === 'col_2' && num % 3 === 2) totalWin += amount * 3;
      else if (key === 'col_3' && num % 3 === 0) totalWin += amount * 3;
    }
  }
  return totalWin;
}

function broadcastState() {
  const leaderboard = Object.values(gameState.players)
    .map(p => ({ id: p.id, name: p.name, chips: p.chips, currentBet: Object.values(p.bets).reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.chips - a.chips);

  io.emit('gameState', {
    phase: gameState.phase,
    timeLeft: gameState.timeLeft,
    winningNumber: gameState.winningNumber,
    history: gameState.history.slice(0, 12),
    players: leaderboard
  });
}

// Game Loop Timer
setInterval(() => {
  gameState.timeLeft--;

  if (gameState.timeLeft <= 0) {
    if (gameState.phase === 'BETTING') {
      // Start Spinning
      gameState.phase = 'SPINNING';
      gameState.timeLeft = SPIN_DURATION;
      const randomIndex = Math.floor(Math.random() * WHEEL_NUMBERS.length);
      gameState.winningNumber = WHEEL_NUMBERS[randomIndex];
      io.emit('spinStart', { winningNumber: gameState.winningNumber });
    } else if (gameState.phase === 'SPINNING') {
      // Show Result & Pay Out
      gameState.phase = 'RESULT';
      gameState.timeLeft = RESULT_DURATION;
      gameState.history.unshift(gameState.winningNumber);
      if (gameState.history.length > 20) gameState.history.pop();

      for (const socketId in gameState.players) {
        const player = gameState.players[socketId];
        const winAmount = calculatePayout(gameState.winningNumber, player.bets);
        if (winAmount > 0) {
          player.chips += winAmount;
        }
        io.to(socketId).emit('roundResult', {
          winningNumber: gameState.winningNumber,
          color: getNumberColor(gameState.winningNumber),
          winAmount,
          newBalance: player.chips
        });
        player.bets = {};
      }
    } else if (gameState.phase === 'RESULT') {
      // Back to Betting
      gameState.phase = 'BETTING';
      gameState.timeLeft = BETTING_DURATION;
      gameState.winningNumber = null;
    }
  }

  broadcastState();
}, 1000);

io.on('connection', (socket) => {
  const defaultName = `Player_${socket.id.substring(0, 4).toUpperCase()}`;
  gameState.players[socket.id] = {
    id: socket.id,
    name: defaultName,
    chips: 5000, // Starting fake casino chips (Jetons)
    bets: {}
  };

  socket.emit('initPlayer', {
    id: socket.id,
    name: defaultName,
    chips: 5000,
    wheelNumbers: WHEEL_NUMBERS
  });
  broadcastState();

  socket.on('setName', (name) => {
    if (typeof name === 'string' && name.trim().length > 0) {
      gameState.players[socket.id].name = name.trim().substring(0, 16);
      broadcastState();
    }
  });

  socket.on('placeBet', ({ betKey, amount }) => {
    const player = gameState.players[socket.id];
    if (!player || gameState.phase !== 'BETTING') return;
    const chipVal = parseInt(amount, 10);
    if (isNaN(chipVal) || chipVal <= 0 || player.chips < chipVal) return;

    player.chips -= chipVal;
    player.bets[betKey] = (player.bets[betKey] || 0) + chipVal;

    socket.emit('updateBalance', { chips: player.chips, bets: player.bets });
    broadcastState();
  });

  socket.on('clearBets', () => {
    const player = gameState.players[socket.id];
    if (!player || gameState.phase !== 'BETTING') return;

    const refunded = Object.values(player.bets).reduce((a, b) => a + b, 0);
    player.chips += refunded;
    player.bets = {};

    socket.emit('updateBalance', { chips: player.chips, bets: player.bets });
    broadcastState();
  });

  socket.on('claimFreeChips', () => {
    const player = gameState.players[socket.id];
    if (!player) return;
    if (player.chips < 500) {
      player.chips += 2000;
      socket.emit('updateBalance', { chips: player.chips, bets: player.bets, bonusClaimed: true });
      broadcastState();
    }
  });

  socket.on('disconnect', () => {
    delete gameState.players[socket.id];
    broadcastState();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Roulette Online Server running on http://localhost:${PORT}`);
});
