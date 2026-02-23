/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Shield, Target, Trophy, AlertTriangle, RefreshCw, Zap, Rocket } from 'lucide-react';

// --- Types ---

interface Point {
  x: number;
  y: number;
}

interface Entity extends Point {
  id: string;
}

interface Missile extends Entity {
  targetX: number;
  targetY: number;
  startX: number;
  startY: number;
  progress: number; // 0 to 1
  speed: number;
}

interface EnemyRocket extends Entity {
  targetX: number;
  targetY: number;
  startX: number;
  startY: number;
  progress: number;
  speed: number;
}

interface Explosion extends Entity {
  radius: number;
  maxRadius: number;
  life: number; // 0 to 1
  isExpanding: boolean;
}

interface City extends Entity {
  isDestroyed: boolean;
}

interface Battery extends Entity {
  isDestroyed: boolean;
  ammo: number;
  maxAmmo: number;
}

type GameState = 'START' | 'PLAYING' | 'WON' | 'LOST';

// --- Constants ---

const WIN_SCORE = 1000;
const POINTS_PER_ROCKET = 20;
const EXPLOSION_SPEED = 0.02;
const EXPLOSION_MAX_RADIUS = 40;
const ROCKET_SPAWN_CHANCE = 0.015; // Chance per frame

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  
  // Game State
  const [gameState, setGameState] = useState<GameState>('START');
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(1);
  const [language, setLanguage] = useState<'zh' | 'en'>('zh');

  // Refs for game loop data (to avoid React state overhead in loop)
  const missilesRef = useRef<Missile[]>([]);
  const enemiesRef = useRef<EnemyRocket[]>([]);
  const explosionsRef = useRef<Explosion[]>([]);
  const citiesRef = useRef<City[]>([]);
  const batteriesRef = useRef<Battery[]>([]);
  const frameIdRef = useRef<number | null>(null);
  const dimensionsRef = useRef({ width: 0, height: 0 });

  // --- Initialization ---

  const initGame = useCallback(() => {
    const { width, height } = dimensionsRef.current;
    
    // Reset collections
    missilesRef.current = [];
    enemiesRef.current = [];
    explosionsRef.current = [];
    
    // Init Cities
    const cityCount = 6;
    const citySpacing = width / (cityCount + 4);
    citiesRef.current = Array.from({ length: cityCount }).map((_, i) => ({
      id: `city-${i}`,
      x: citySpacing * (i + (i < 3 ? 1.5 : 2.5)),
      y: height - 40,
      isDestroyed: false,
    }));

    // Init Batteries
    batteriesRef.current = [
      { id: 'bat-0', x: citySpacing * 0.5, y: height - 50, isDestroyed: false, ammo: 20, maxAmmo: 20 },
      { id: 'bat-1', x: width / 2, y: height - 50, isDestroyed: false, ammo: 40, maxAmmo: 40 },
      { id: 'bat-2', x: width - citySpacing * 0.5, y: height - 50, isDestroyed: false, ammo: 20, maxAmmo: 20 },
    ];

    setScore(0);
    setLevel(1);
  }, []);

  const handleResize = useCallback(() => {
    if (containerRef.current && canvasRef.current) {
      const { clientWidth, clientHeight } = containerRef.current;
      canvasRef.current.width = clientWidth;
      canvasRef.current.height = clientHeight;
      dimensionsRef.current = { width: clientWidth, height: clientHeight };
      
      // Re-init if game hasn't started or needs repositioning
      if (gameState === 'START') {
        initGame();
      }
    }
  }, [gameState, initGame]);

  useEffect(() => {
    window.addEventListener('resize', handleResize);
    handleResize();
    return () => window.removeEventListener('resize', handleResize);
  }, [handleResize]);

  // --- Game Logic ---

  const spawnEnemy = useCallback(() => {
    const { width, height } = dimensionsRef.current;
    const startX = Math.random() * width;
    const startY = 0;
    
    // Target either a city or a battery
    const targets = [
      ...citiesRef.current.filter(c => !c.isDestroyed),
      ...batteriesRef.current.filter(b => !b.isDestroyed)
    ];
    
    if (targets.length === 0) return;
    
    const target = targets[Math.floor(Math.random() * targets.length)];
    
    enemiesRef.current.push({
      id: Math.random().toString(36).substr(2, 9),
      x: startX,
      y: startY,
      startX,
      startY,
      targetX: target.x,
      targetY: target.y,
      progress: 0,
      speed: 0.0016,
    });
  }, [level]);

  const fireMissile = (targetX: number, targetY: number) => {
    if (gameState !== 'PLAYING') return;

    // Find closest battery with ammo
    const availableBatteries = batteriesRef.current
      .filter(b => !b.isDestroyed && b.ammo > 0)
      .sort((a, b) => {
        const distA = Math.hypot(a.x - targetX, a.y - targetY);
        const distB = Math.hypot(b.x - targetX, b.y - targetY);
        return distA - distB;
      });

    if (availableBatteries.length === 0) return;

    const battery = availableBatteries[0];
    battery.ammo -= 1;

    missilesRef.current.push({
      id: Math.random().toString(36).substr(2, 9),
      x: battery.x,
      y: battery.y,
      startX: battery.x,
      startY: battery.y,
      targetX,
      targetY,
      progress: 0,
      speed: 0.02,
    });
  };

  const update = useCallback(() => {
    if (gameState !== 'PLAYING') return;

    // 1. Spawn enemies
    if (Math.random() < ROCKET_SPAWN_CHANCE * (1 + level * 0.1)) {
      spawnEnemy();
    }

    // 2. Update Missiles
    missilesRef.current = missilesRef.current.filter(m => {
      m.progress += m.speed;
      m.x = m.startX + (m.targetX - m.startX) * m.progress;
      m.y = m.startY + (m.targetY - m.startY) * m.progress;

      if (m.progress >= 1) {
        // Create explosion at target
        explosionsRef.current.push({
          id: Math.random().toString(36).substr(2, 9),
          x: m.targetX,
          y: m.targetY,
          radius: 0,
          maxRadius: EXPLOSION_MAX_RADIUS,
          life: 0,
          isExpanding: true,
        });
        return false;
      }
      return true;
    });

    // 3. Update Explosions
    explosionsRef.current = explosionsRef.current.filter(e => {
      if (e.isExpanding) {
        e.life += EXPLOSION_SPEED;
        e.radius = e.maxRadius * e.life;
        if (e.life >= 1) e.isExpanding = false;
      } else {
        e.life -= EXPLOSION_SPEED;
        e.radius = e.maxRadius * e.life;
        if (e.life <= 0) return false;
      }
      return true;
    });

    // 4. Update Enemies & Collisions
    enemiesRef.current = enemiesRef.current.filter(enemy => {
      enemy.progress += enemy.speed;
      enemy.x = enemy.startX + (enemy.targetX - enemy.startX) * enemy.progress;
      enemy.y = enemy.startY + (enemy.targetY - enemy.startY) * enemy.progress;

      // Check collision with explosions
      for (const explosion of explosionsRef.current) {
        const dist = Math.hypot(enemy.x - explosion.x, enemy.y - explosion.y);
        if (dist < explosion.radius) {
          setScore(prev => {
            const newScore = prev + POINTS_PER_ROCKET;
            if (newScore >= WIN_SCORE) setGameState('WON');
            return newScore;
          });
          return false;
        }
      }

      // Check impact
      if (enemy.progress >= 1) {
        // Impact!
        const targetCity = citiesRef.current.find(c => c.x === enemy.targetX && c.y === enemy.targetY);
        if (targetCity) targetCity.isDestroyed = true;

        const targetBattery = batteriesRef.current.find(b => b.x === enemy.targetX && b.y === enemy.targetY);
        if (targetBattery) targetBattery.isDestroyed = true;

        // Check lose condition
        if (batteriesRef.current.every(b => b.isDestroyed)) {
          setGameState('LOST');
        }

        // Create small impact explosion
        explosionsRef.current.push({
          id: Math.random().toString(36).substr(2, 9),
          x: enemy.targetX,
          y: enemy.targetY,
          radius: 0,
          maxRadius: 20,
          life: 0,
          isExpanding: true,
        });
        return false;
      }
      return true;
    });
  }, [gameState, level, spawnEnemy]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = dimensionsRef.current;

    // Clear
    ctx.fillStyle = '#0a0a0f';
    ctx.fillRect(0, 0, width, height);

    // Draw Ground
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, height - 30, width, 30);

    // Draw Cities
    citiesRef.current.forEach(city => {
      if (city.isDestroyed) {
        ctx.fillStyle = '#333';
        ctx.fillRect(city.x - 15, city.y - 5, 30, 5);
      } else {
        ctx.fillStyle = '#4ecca3';
        ctx.fillRect(city.x - 15, city.y - 20, 30, 20);
        // Windows
        ctx.fillStyle = '#fff';
        ctx.fillRect(city.x - 10, city.y - 15, 5, 5);
        ctx.fillRect(city.x + 5, city.y - 15, 5, 5);
      }
    });

    // Draw Batteries
    batteriesRef.current.forEach(bat => {
      if (bat.isDestroyed) {
        ctx.fillStyle = '#333';
        ctx.beginPath();
        ctx.arc(bat.x, bat.y, 15, Math.PI, 0);
        ctx.fill();
      } else {
        ctx.fillStyle = '#f2711c';
        ctx.beginPath();
        ctx.arc(bat.x, bat.y, 20, Math.PI, 0);
        ctx.fill();
        
        // Cannon
        ctx.strokeStyle = '#f2711c';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(bat.x, bat.y - 10);
        ctx.lineTo(bat.x, bat.y - 30);
        ctx.stroke();

        // Ammo count
        ctx.fillStyle = '#fff';
        ctx.font = '12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(bat.ammo.toString(), bat.x, bat.y + 15);
      }
    });

    // Draw Enemy Rockets
    enemiesRef.current.forEach(enemy => {
      // Trail gradient
      const trailGradient = ctx.createLinearGradient(enemy.startX, enemy.startY, enemy.x, enemy.y);
      trailGradient.addColorStop(0, 'rgba(255, 77, 77, 0)');
      trailGradient.addColorStop(1, 'rgba(255, 77, 77, 0.7)');
      
      ctx.strokeStyle = trailGradient;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(enemy.startX, enemy.startY);
      ctx.lineTo(enemy.x, enemy.y);
      ctx.stroke();

      // Rocket head glow
      const headGlow = ctx.createRadialGradient(enemy.x, enemy.y, 0, enemy.x, enemy.y, 8);
      headGlow.addColorStop(0, '#fff');
      headGlow.addColorStop(0.3, '#ff4d4d');
      headGlow.addColorStop(1, 'rgba(255, 77, 77, 0)');
      
      ctx.fillStyle = headGlow;
      ctx.beginPath();
      ctx.arc(enemy.x, enemy.y, 8, 0, Math.PI * 2);
      ctx.fill();

      // Solid core for clarity
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(enemy.x, enemy.y, 2, 0, Math.PI * 2);
      ctx.fill();
    });

    // Draw Missiles
    missilesRef.current.forEach(m => {
      // Missile trail
      ctx.strokeStyle = 'rgba(77, 171, 255, 0.4)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(m.startX, m.startY);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Missile head
      const missileGlow = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 4);
      missileGlow.addColorStop(0, '#fff');
      missileGlow.addColorStop(1, '#4dabff');
      
      ctx.fillStyle = missileGlow;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 3, 0, Math.PI * 2);
      ctx.fill();

      // Target marker X (prettier)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 1.5;
      const s = 5;
      ctx.beginPath();
      ctx.moveTo(m.targetX - s, m.targetY - s);
      ctx.lineTo(m.targetX + s, m.targetY + s);
      ctx.moveTo(m.targetX + s, m.targetY - s);
      ctx.lineTo(m.targetX - s, m.targetY + s);
      ctx.stroke();
      
      // Target circle
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.beginPath();
      ctx.arc(m.targetX, m.targetY, 8, 0, Math.PI * 2);
      ctx.stroke();
    });

    // Draw Explosions
    explosionsRef.current.forEach(e => {
      const gradient = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.radius);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
      gradient.addColorStop(0.5, 'rgba(255, 165, 0, 0.5)');
      gradient.addColorStop(1, 'rgba(255, 0, 0, 0)');
      
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fill();
    });

  }, []);

  const gameLoop = useCallback(() => {
    update();
    draw();
    frameIdRef.current = requestAnimationFrame(gameLoop);
  }, [update, draw]);

  useEffect(() => {
    if (gameState === 'PLAYING') {
      frameIdRef.current = requestAnimationFrame(gameLoop);
    } else {
      if (frameIdRef.current) cancelAnimationFrame(frameIdRef.current);
      draw(); // Draw final state
    }
    return () => {
      if (frameIdRef.current) cancelAnimationFrame(frameIdRef.current);
    };
  }, [gameState, gameLoop, draw]);

  // --- Handlers ---

  const startGame = () => {
    initGame();
    setGameState('PLAYING');
  };

  const handleCanvasClick = (e: React.MouseEvent | React.TouchEvent) => {
    if (gameState !== 'PLAYING') return;
    
    let clientX, clientY;
    if ('touches' in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    const rect = canvasRef.current?.getBoundingClientRect();
    if (rect) {
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      fireMissile(x, y);
    }
  };

  const t = {
    zh: {
      title: 'Tina新星防御',
      start: '开始游戏',
      win: '防御成功！',
      lose: '防线溃败...',
      score: '得分',
      target: '目标',
      replay: '再玩一次',
      desc: '点击屏幕发射拦截导弹，保护城市免受火箭袭击。',
      lang: 'English'
    },
    en: {
      title: 'Tina Nova Defense',
      start: 'Start Game',
      win: 'Defense Successful!',
      lose: 'Defense Failed...',
      score: 'Score',
      target: 'Target',
      replay: 'Play Again',
      desc: 'Click to fire interceptors. Protect cities from falling rockets.',
      lang: '中文'
    }
  }[language];

  return (
    <div 
      ref={containerRef}
      className="relative w-full h-screen bg-[#0a0a0f] overflow-hidden font-sans text-white select-none"
    >
      {/* Game Canvas */}
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        onTouchStart={handleCanvasClick}
        className="block w-full h-full cursor-crosshair"
      />

      {/* HUD */}
      <div className="absolute top-0 left-0 w-full p-4 flex justify-between items-start pointer-events-none">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2 bg-black/40 backdrop-blur-md px-4 py-2 rounded-full border border-white/10">
            <Trophy className="w-4 h-4 text-yellow-400" />
            <span className="text-sm font-mono tracking-wider">
              {t.score}: <span className="text-yellow-400 font-bold">{score}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 bg-black/40 backdrop-blur-md px-4 py-2 rounded-full border border-white/10">
            <Target className="w-4 h-4 text-emerald-400" />
            <span className="text-sm font-mono tracking-wider">
              {t.target}: <span className="text-emerald-400 font-bold">{WIN_SCORE}</span>
            </span>
          </div>
        </div>

        <button 
          onClick={() => setLanguage(l => l === 'zh' ? 'en' : 'zh')}
          className="pointer-events-auto bg-white/10 hover:bg-white/20 px-3 py-1 rounded-md text-xs transition-colors"
        >
          {t.lang}
        </button>
      </div>

      {/* Overlays */}
      <AnimatePresence>
        {gameState !== 'PLAYING' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="max-w-md w-full bg-[#151619] border border-white/10 rounded-3xl p-8 text-center shadow-2xl"
            >
              {gameState === 'START' && (
                <>
                  <div className="w-20 h-20 bg-emerald-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
                    <Shield className="w-10 h-10 text-emerald-500" />
                  </div>
                  <h1 className="text-4xl font-bold mb-4 tracking-tight">{t.title}</h1>
                  <p className="text-gray-400 mb-8 leading-relaxed">{t.desc}</p>
                  <button
                    onClick={startGame}
                    className="w-full bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-4 rounded-2xl flex items-center justify-center gap-2 transition-all active:scale-95 shadow-lg shadow-emerald-500/20"
                  >
                    <Zap className="w-5 h-5 fill-current" />
                    {t.start}
                  </button>
                </>
              )}

              {gameState === 'WON' && (
                <>
                  <div className="w-20 h-20 bg-yellow-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
                    <Trophy className="w-10 h-10 text-yellow-500" />
                  </div>
                  <h2 className="text-4xl font-bold mb-2 text-yellow-500">{t.win}</h2>
                  <p className="text-gray-400 mb-8">{t.score}: {score}</p>
                  <button
                    onClick={startGame}
                    className="w-full bg-yellow-500 hover:bg-yellow-600 text-black font-bold py-4 rounded-2xl flex items-center justify-center gap-2 transition-all active:scale-95"
                  >
                    <RefreshCw className="w-5 h-5" />
                    {t.replay}
                  </button>
                </>
              )}

              {gameState === 'LOST' && (
                <>
                  <div className="w-20 h-20 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
                    <AlertTriangle className="w-10 h-10 text-red-500" />
                  </div>
                  <h2 className="text-4xl font-bold mb-2 text-red-500">{t.lose}</h2>
                  <p className="text-gray-400 mb-8">{t.score}: {score}</p>
                  <button
                    onClick={startGame}
                    className="w-full bg-red-500 hover:bg-red-600 text-white font-bold py-4 rounded-2xl flex items-center justify-center gap-2 transition-all active:scale-95"
                  >
                    <RefreshCw className="w-5 h-5" />
                    {t.replay}
                  </button>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Controls Hint */}
      {gameState === 'PLAYING' && (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.5 }}
          className="absolute bottom-10 left-1/2 -translate-x-1/2 pointer-events-none text-[10px] uppercase tracking-[0.2em] text-white/30"
        >
          Tap to Intercept
        </motion.div>
      )}
    </div>
  );
}
