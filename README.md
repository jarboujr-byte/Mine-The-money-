# Royal Roulette — Online Multiplayer Simulator (Virtual Jetons)

A real-time multiplayer European Roulette web application powered by **Node.js**, **Express**, and **Socket.IO**, using virtual casino chips (**Jetons**) with zero real-money transactions.

## Features
- **Real-Time Multiplayer Table:** Shared 20-second betting timer, synchronized wheel spin, live number history, and online player leaderboard.
- **Full European Roulette Rules:** Numbers 0–36, Straight-Up bets (35:1), Red/Black, Even/Odd, High/Low (1:1), Dozens & Columns (2:1).
- **Virtual Jeton System:** Players start with **5,000 Jetons**, can select chip denominations (10, 50, 100, 500, 1K), clear bets, and claim a free **+2,000 Jeton** refill whenever their balance drops below 500.

## How to Run Locally
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the server:
   ```bash
   npm start
   ```
3. Open your browser at `http://localhost:3000` (open multiple tabs to test multiplayer synchronization).
