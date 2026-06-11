import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';

// 1. 定义交互状态
type CakeState = 'WAITING' | 'BLOWING' | 'EXTINGUISHED';

// --- 2. 火焰组件 (具有晃动和渐变熄灭动画) ---
interface FlameProps {
  status: CakeState;
}

function Flame({ status }: FlameProps) {
  const flameRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  useFrame((state) => {
    if (!flameRef.current || !lightRef.current) return;
    const t = state.clock.getElapsedTime();

    if (status === 'WAITING') {
      // 正常状态：轻微闪烁和自然呼吸感
      const flicker = Math.sin(t * 15) * 0.05 + Math.cos(t * 8) * 0.03;
      flameRef.current.position.x = flicker * 0.5;
      flameRef.current.scale.set(1 + flicker, 1 + Math.sin(t * 10) * 0.1, 1);
      lightRef.current.intensity = 8 + Math.sin(t * 20) * 2;
    } else if (status === 'BLOWING') {
      // 吹气状态：剧烈向后摇晃，并开始缩减高度
      flameRef.current.position.x = Math.sin(t * 50) * 0.3 + 0.2; // 吹偏效果
      flameRef.current.scale.y = THREE.MathUtils.lerp(flameRef.current.scale.y, 0.2, 0.1);
      flameRef.current.scale.x = THREE.MathUtils.lerp(flameRef.current.scale.x, 0.5, 0.1);
      lightRef.current.intensity = THREE.MathUtils.lerp(lightRef.current.intensity, 2, 0.1);
    } else if (status === 'EXTINGUISHED') {
      // 熄灭状态：完全消失
      flameRef.current.scale.set(0, 0, 0);
      lightRef.current.intensity = 0;
    }
  });

  return (
    <group position={[0, 1.8, 0]}>
      {/* 蜡烛火光光源 */}
      <pointLight ref={lightRef} color="#ff9900" distance={10} decay={2} castShadow />
      
      {/* 外焰 */}
      <mesh ref={flameRef}>
        <coneGeometry args={[0.18, 0.5, 16]} />
        <meshBasicMaterial color="#ff5500" />
        
        {/* 内焰 */}
        <mesh position={[0, -0.05, 0]} scale={0.6}>
          <coneGeometry args={[0.18, 0.5, 16]} />
          <meshBasicMaterial color="#ffcc00" />
        </mesh>
      </mesh>
    </group>
  );
}

// --- 3. 拟真烟雾粒子系统 (高性能 InstancedMesh) ---
function SmokeParticles({ active }: { active: boolean }) {
  const count = 35;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  
  // 静态初始化粒子物理属性
  const particles = useMemo(() => {
    const data = [];
    for (let i = 0; i < count; i++) {
      data.push({
        x: 0,
        y: 1.8, // 从烛芯开始冒烟
        z: 0,
        vx: (Math.random() - 0.5) * 0.4, // 风吹散开
        vy: Math.random() * 0.5 + 0.3,   // 向上飘升
        vz: (Math.random() - 0.5) * 0.4,
        size: Math.random() * 0.08 + 0.04,
        life: Math.random(), // 错开初始生命周期
        maxLife: 1.2 + Math.random() * 0.5
      });
    }
    return data;
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, delta) => {
    if (!meshRef.current) return;

    particles.forEach((p, i) => {
      if (active) {
        p.life += delta;
        p.x += p.vx * delta;
        p.y += p.vy * delta;
        p.z += p.vz * delta;

        // 模拟空气阻力使烟雾变慢且向上微动
        p.vx *= 0.95;
        p.vz *= 0.95;

        // 烟雾消散重置或逐渐缩小
        if (p.life > p.maxLife) {
          p.x = (Math.random() - 0.5) * 0.05;
          p.y = 1.8;
          p.z = (Math.random() - 0.5) * 0.05;
          p.life = 0;
          p.vx = (Math.random() - 0.5) * 0.3;
        }

        dummy.position.set(p.x, p.y, p.z);
        // 模拟烟雾随着上升先膨胀后淡出消散
        const progress = p.life / p.maxLife;
        const scale = p.size * (1 + progress * 2) * (1 - progress);
        dummy.scale.set(scale, scale, scale);
      } else {
        // 没吹灭时粒子隐藏在下方
        dummy.scale.set(0, 0, 0);
      }
      
      dummy.updateMatrix();
      meshRef.current!.setMatrixAt(i, dummy.matrix);
    });
    
    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[null as any, null as any, count]}>
      <sphereGeometry args={[1, 8, 8]} />
      <meshStandardMaterial color="#e0e0e0" transparent opacity={0.3} roughness={0.9} metalness={0.1} />
    </instancedMesh>
  );
}

// --- 4. 蜡烛组件 ---
function Candle({ status }: { status: CakeState }) {
  return (
    <group position={[0, 0.6, 0]}>
      {/* 蜡烛本体 */}
      <mesh castShadow receiveShadow>
        <cylinderGeometry args={[0.06, 0.06, 0.8, 16]} />
        <meshStandardMaterial color="#ff4466" roughness={0.4} />
      </mesh>
      {/* 烛芯 */}
      <mesh position={[0, 0.42, 0]}>
        <cylinderGeometry args={[0.01, 0.01, 0.08, 8]} />
        <meshBasicMaterial color="#333333" />
      </mesh>
      {/* 火焰组件 */}
      <Flame status={status} />
      {/* 烟雾组件 */}
      <SmokeParticles active={status === 'EXTINGUISHED'} />
    </group>
  );
}

// --- 5. 高保真精美生日蛋糕模型 ---
function BirthdayCake() {
  return (
    <group position={[0, -0.5, 0]}>
      {/* 底层蛋糕大主体 */}
      <mesh position={[0, 0, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[2.2, 2.2, 0.8, 64]} />
        <meshStandardMaterial color="#fdf6ec" roughness={0.3} /> {/* 象牙白奶油 */}
      </mesh>

      {/* 底层草莓酱夹心层 */}
      <mesh position={[0, 0, 0]} scale={[1.01, 0.1, 1.01]}>
        <cylinderGeometry args={[2.2, 2.2, 0.8, 64]} />
        <meshStandardMaterial color="#ff2255" roughness={0.6} />
      </mesh>

      {/* 上层较小蛋糕 */}
      <mesh position={[0, 0.6, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.5, 1.5, 0.6, 64]} />
        <meshStandardMaterial color="#ffccd5" roughness={0.3} /> {/* 浅粉色奶油 */}
      </mesh>

      {/* 顶层巧克力淋酱纹路 (使用多边形环模拟) */}
      <mesh position={[0, 0.91, 0]} receiveShadow>
        <torusGeometry args={[1.4, 0.04, 12, 48]} rotation={[Math.PI / 2, 0, 0]} />
        <meshStandardMaterial color="#4a2c11" roughness={0.2} /> {/* 丝滑巧克力 */}
      </mesh>

      {/* 蛋糕顶部的奶油裱花小球 */}
      {Array.from({ length: 8 }).map((_, i) => {
        const angle = (i * Math.PI * 2) / 8;
        const radius = 1.1;
        return (
          <mesh 
            key={i} 
            position={[Math.cos(angle) * radius, 0.93, Math.sin(angle) * radius]}
            castShadow
          >
            <sphereGeometry args={[0.12, 16, 16]} />
            <meshStandardMaterial color="#ffffff" roughness={0.4} />
          </mesh>
        );
      })}
    </group>
  );
}

// --- 6. 核心场景控制与渲染 ---
export default function BirthdayCakeSimulation() {
  const [status, setStatus] = useState<CakeState>('WAITING');

  const handleBlow = () => {
    if (status !== 'WAITING') return;
    setStatus('BLOWING');
    
    // 1.2秒的剧烈晃动过渡后正式熄灭并生烟
    setTimeout(() => {
      setStatus('EXTINGUISHED');
    }, 1200);
  };

  const handleReset = () => {
    setStatus('WAITING');
  };

  return (
    <div style={{ width: '100vw', height: '100vh', background: 'radial-gradient(circle, #1a1525 0%, #0a0810 100%)', position: 'relative', fontFamily: 'sans-serif' }}>
      
      {/* 顶部标题与祝福语 */}
      <div style={{ position: 'absolute', top: '40px', width: '100%', textAlign: 'center', zIndex: 10, pointerEvents: 'none' }}>
        <h1 style={{ color: '#fff', fontSize: '2.5rem', margin: '0 0 10px 0', letterSpacing: '2px', textShadow: '0 0 10px rgba(255,105,180,0.6)' }}>
          🎂 张茵，生日快乐！
        </h1>
        <p style={{ color: '#aaa', fontSize: '1rem', margin: 0 }}>
          {status === 'WAITING' && '许个愿吧，然后点击下方的按钮吹灭蜡烛吧 ~'}
          {status === 'BLOWING' && '呼—— 呼—— 正在努力吹气中！💨'}
          {status === 'EXTINGUISHED' && '愿望统统都实现！✨ 愿你眼里有光，心中有爱。'}
        </p>
      </div>

      {/* R3F Canvas 3D 画布 */}
      <Canvas shadows>
        <PerspectiveCamera makeDefault position={[0, 3, 6]} fov={50} />
        <OrbitControls 
          enableDamping 
          maxPolarAngle={Math.PI / 2 - 0.05} // 防止相机穿透地面
          minDistance={3}
          maxDistance={10}
        />
        
        {/* 环境与舞台灯光 */}
        <ambientLight intensity={0.4} />
        <directionalLight 
          position={[5, 8, 5]} 
          intensity={1.2} 
          castShadow 
          shadow-mapSize={[2048, 2048]} 
        />
        {/* 舞台下方托盘反光加强 */}
        <directionalLight position={[-3, -2, -3]} intensity={0.3} color="#ffccd5" />

        {/* 3D 实体模型组 */}
        <group position={[0, -0.2, 0]}>
          <BirthdayCake />
          <Candle status={status} />
          
          {/* 金色高光镜面底盘 */}
          <mesh position={[0, -0.52, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
            <planeGeometry args={[6, 6]} />
            <meshStandardMaterial color="#d4af37" roughness={0.1} metalness={0.8} />
          </mesh>
        </group>
      </Canvas>

      {/* 底部控制台 UI Overlay */}
      <div style={{ position: 'absolute', bottom: '50px', width: '100%', display: 'flex', justifyContent: 'center', gap: '20px', zIndex: 10 }}>
        {status === 'WAITING' && (
          <button
            onClick={handleBlow}
            style={{
              padding: '14px 32px',
              fontSize: '1.2rem',
              fontWeight: 'bold',
              color: '#fff',
              background: 'linear-gradient(45deg, #ff416c, #ff4b2b)',
              border: 'none',
              borderRadius: '30px',
              cursor: 'pointer',
              boxShadow: '0 5px 15px rgba(255, 75, 43, 0.4)',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.05)')}
            onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
          >
            呼—— 吹蜡烛 💨
          </button>
        )}

        {(status === 'BLOWING' || status === 'EXTINGUISHED') && (
          <button
            onClick={handleReset}
            disabled={status === 'BLOWING'}
            style={{
              padding: '14px 32px',
              fontSize: '1.2rem',
              fontWeight: 'bold',
              color: '#fff',
              background: status === 'BLOWING' ? '#555' : 'linear-gradient(45deg, #11998e, #38ef7d)',
              border: 'none',
              borderRadius: '30px',
              cursor: status === 'BLOWING' ? 'not-allowed' : 'pointer',
              boxShadow: status === 'BLOWING' ? 'none' : '0 5px 15px rgba(56, 239, 125, 0.4)',
              transition: 'all 0.2s ease',
            }}
          >
            {status === 'BLOWING' ? '正在吹熄...' : '点燃蜡烛，再玩一次 🔄'}
          </button>
        )}
      </div>
    </div>
  );
}