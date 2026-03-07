# 🟥🟧🟨🟩🟦⬜ CubePilot

**Scan → Edit → Solve** — a camera-powered Rubik's Cube solver that runs entirely in your browser.

Point your phone or webcam at each face of a 3×3 cube. CubePilot auto-detects sticker colors in real time, validates the scanned state, and walks you through an optimal solution one move at a time.

---

## ✨ Features

- **Real-time camera scanning** — Hold each face in front of the camera and colors are detected frame-by-frame using HSV-based classification with median-of-channels sampling for accuracy on glossy stickers.
- **Auto-capture with stability detection** — Once the detected colors stabilize for 3 consecutive frames, the face is automatically captured with a satisfying flash animation.
- **Interactive 3D cube** — A CSS 3D-transformed cube renders all six faces. Drag to rotate, click a face to edit, and watch it animate between views as you scan.
- **Manual entry & color editing** — Tap any sticker to correct mis-reads. Rotate entire faces, rescan individual sides, or enter colors manually if the camera isn't available.
- **Server-side solving** — The scanned state is validated and solved on the server using [Herbert Kociemba's two-phase algorithm](https://github.com/nicbarker/cubejs) via the `cubejs` library.
- **Step-by-step guided solve** — Navigate forwards and backwards through every move with a large move indicator, natural-language description, and a rainbow progress bar.
- **Dark-mode-first design** — Rubik's-inspired gradient glow backgrounds, custom grid overlays, and a curated color palette built on Space Grotesk and IBM Plex Mono.
- **Fully responsive** — Works on mobile (rear camera preferred), tablets, and desktops.

---

## 🛠 Tech Stack

| Layer           | Technology                                                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Framework       | [Next.js 16](https://nextjs.org/) (App Router, Turbopack)                                                                          |
| Language        | TypeScript 5                                                                                                                       |
| UI              | React 19, CSS 3D transforms                                                                                                        |
| Styling         | Tailwind CSS 4, vanilla CSS animations                                                                                             |
| Solver          | [`cubejs`](https://github.com/nicbarker/cubejs) (Kociemba two-phase)                                                               |
| Fonts           | [Space Grotesk](https://fonts.google.com/specimen/Space+Grotesk), [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono) |
| Package Manager | pnpm                                                                                                                               |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js** ≥ 18
- **pnpm** ≥ 9 (or use `npm` / `yarn`)

### Installation

```bash
# Clone the repository
git clone https://github.com/your-username/cubiq.git
cd cubiq

# Install dependencies
pnpm install

# Start the dev server
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

> [!TIP]
> For the best scanning experience, use a mobile device with a rear-facing camera. In desktop browsers, any webcam will work.

---

## 📂 Project Structure

```
cubiq/
├── app/
│   ├── api/
│   │   └── solve/
│   │       └── route.ts          # POST /api/solve — validates & solves the cube
│   ├── globals.css               # Design tokens, glow backgrounds, animations
│   ├── layout.tsx                # Root layout with fonts & metadata
│   └── page.tsx                  # Entry point → renders CubePilotApp
├── components/
│   ├── camera-scanner.tsx        # Webcam feed, grid overlay, auto-capture loop
│   ├── cube-3d.tsx               # Interactive CSS 3D cube with drag-to-rotate
│   ├── cube-face-grid.tsx        # Flat 3×3 sticker grid (used in edit stage)
│   ├── cube-net-preview.tsx      # Unfolded net layout of all six faces
│   └── cube-pilot-app.tsx        # Main app component — state machine & all stages
├── lib/
│   ├── cn.ts                     # Tailwind className merge utility
│   └── cube/
│       ├── color-detection.ts    # RGB → HSV classification, median sampling
│       ├── constants.ts          # Face configs, scan order, color palette
│       ├── solver.ts             # Server-only Kociemba solver wrapper
│       ├── state.ts              # Facelet string builder, rotation, validation
│       └── types.ts              # Shared types (CubeColor, FaceKey, etc.)
├── types/
│   └── cubejs.d.ts               # Type declarations for the cubejs package
└── public/                       # Static assets
```

---

## 🔄 How It Works

### 1. Scanning

The camera feed is rendered in a `<video>` element. Every **250 ms**, a canvas grabs the center 72% of the frame, splits it into a 3×3 grid, and samples each cell using **median-of-channels RGB** (more robust than averaging against specular highlights). The RGB values are converted to HSV and classified against the six reference colors using a weighted distance score with hue wrapping, white/yellow discrimination, and red-wrap bonuses.

### 2. Stability & Auto-Capture

A stability counter tracks how many consecutive frames produce the same 9-color result. Once the counter hits **3**, the face is locked in with a green flash animation and the app advances to the next face.

### 3. Validation

When all six faces are captured, the app builds a **54-character facelet string** (Kociemba notation) and checks:

- Every color appears exactly 9 times
- All six center stickers are unique
- Corner and edge permutations are valid
- Corner twist sum ≡ 0 (mod 3) and edge flip sum ≡ 0 (mod 2)
- Corner parity equals edge parity

### 4. Solving

The validated facelet string is sent to the `/api/solve` route (server-only to keep the solver tables out of the client bundle). The **cubejs** library initialises its pruning tables once, then solves the cube using Kociemba's two-phase algorithm, returning the moves as an array of standard notation strings (e.g. `R`, `U'`, `F2`).

### 5. Guided Walkthrough

Each move is displayed one at a time with:

- The move in large text (e.g. **R'**)
- A natural-language description (_"Rotate the right face counterclockwise."_)
- A clickable move rail showing all moves
- A gradient progress bar tracking completion

---

## 📜 Available Scripts

| Command      | Description                                 |
| ------------ | ------------------------------------------- |
| `pnpm dev`   | Start the development server with Turbopack |
| `pnpm build` | Create an optimised production build        |
| `pnpm start` | Serve the production build                  |
| `pnpm lint`  | Run ESLint across the project               |

---

## 🎨 Design System

The app uses a dark-mode-first design with Rubik's Cube-inspired accents:

| Color         | Hex       | Usage                      |
| ------------- | --------- | -------------------------- |
| 🔴 Red        | `#d84a4a` | Right face, error states   |
| 🟠 Orange     | `#ef8e39` | Left face                  |
| 🟡 Yellow     | `#f3c949` | Down face, CTAs, accents   |
| 🟢 Green      | `#38a86c` | Front face, success states |
| 🔵 Blue       | `#3a6ed8` | Back face                  |
| ⚪ White      | `#f6f2e9` | Up face, warm off-white    |
| ⬛ Background | `#0a0a0f` | App background             |

Key visual elements:

- **Rubik glow** — Multi-stop radial gradients creating subtle colored halos
- **Grid texture** — Faint 40 px grid lines for depth
- **Gradient border** — Rainbow border effect using CSS `mask-composite`
- **Shimmer CTA** — Animated gradient sweep on primary buttons
- **Capture flash** — Green overlay animation on successful auto-capture

---

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/awesome-thing`)
3. Commit your changes (`git commit -m 'Add awesome thing'`)
4. Push to the branch (`git push origin feature/awesome-thing`)
5. Open a Pull Request

---

## 📄 License

This project is private. All rights reserved.
