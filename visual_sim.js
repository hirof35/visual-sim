const http = require('http');

// ブラウザに表示するHTMLとJavaScriptのコード
const htmlContent = `
<!DOCTYPE html>
<html lang="ja">
<head>
    <meta charset="UTF-8">
    <title>航空機翼 揚力視覚化シミュレーター</title>
    <style>
        body { font-family: sans-serif; background: #f0f4f8; margin: 20px; color: #333; }
        .container { display: flex; gap: 20px; max-width: 1000px; margin: 0 auto; }
        .controls { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); width: 300px; }
        .visualizer { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); flex-grow: 1; text-align: center; }
        canvas { background: #e0f2fe; border: 1px solid #bae6fd; border-radius: 4px; }
        .slider-group { margin-bottom: 15px; }
        label { display: block; font-weight: bold; margin-bottom: 5px; }
        input[type="range"] { width: 100%; }
        .value-display { text-align: right; font-size: 0.9em; color: #0284c7; font-weight: bold; }
        .stats { margin-top: 20px; padding: 10px; background: #f8fafc; border-radius: 4px; font-size: 1.1em; }
        .warning { color: #ef4444; font-weight: bold; animation: blink 1s infinite; }
        @keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
    </style>
</head>
<body>
    <h1 style="text-align:center;">航空機翼 揚力視覚化シミュレーター</h1>
    <div class="container">
        <div class="controls">
            <div class="slider-group">
                <label>飛行速度 (Speed)</label>
                <input type="range" id="speed" min="0" max="300" value="150">
                <div class="value-display"><span id="speedVal">150</span> km/h</div>
            </div>
            <div class="slider-group">
                <label>迎え角 (Angle of Attack)</label>
                <input type="range" id="aoa" min="-10" max="25" value="5">
                <div class="value-display"><span id="aoaVal">5</span> °</div>
            </div>
            <div class="slider-group">
                <label>高度 (Altitude)</label>
                <input type="range" id="alt" min="0" max="12000" step="500" value="0">
                <div class="value-display"><span id="altVal">0</span> m</div>
            </div>
            <div class="stats">
                <div>空気密度: <span id="rhoDisp">1.225</span> kg/m³</div>
                <div>揚力係数 (Cl): <span id="clDisp">0.70</span></div>
                <div style="font-size: 1.3em; margin-top: 10px; color: #0369a1;">
                    発生揚力: <span id="liftDisp">0</span> kgf
                </div>
                <div id="stallWarning" class="warning" style="display:none; margin-top:10px;">⚠️ 失速 (STALL) しています！</div>
            </div>
        </div>

        <div class="visualizer">
            <canvas id="simCanvas" width="600" height="400"></canvas>
            <p style="color: #64748b; font-size: 0.9em;">青い線：空気の流れ（流線） / 中央：翼の断面（翼型）</p>
        </div>
    </div>

    <script>
        const canvas = document.getElementById('simCanvas');
        const ctx = canvas.getContext('2d');

        // スライダー・表示要素の取得
        const sliders = {
            speed: document.getElementById('speed'),
            aoa: document.getElementById('aoa'),
            alt: document.getElementById('alt')
        };
        const displays = {
            speed: document.getElementById('speedVal'),
            aoa: document.getElementById('aoaVal'),
            alt: document.getElementById('altVal'),
            rho: document.getElementById('rhoDisp'),
            cl: document.getElementById('clDisp'),
            lift: document.getElementById('liftDisp'),
            warning: document.getElementById('stallWarning')
        };

        // 翼設定
        const wingArea = 30; 
        let particles = []; // 流線アニメーション用粒子

        // 流線の初期化
        for(let i=0; i<30; i++) {
            particles.push({
                x: Math.random() * canvas.width,
                y: Math.random() * canvas.height,
                offsetY: (Math.random() - 0.5) * 20
            });
        }

        function updateSimulation() {
            const speed = parseFloat(sliders.speed.value);
            const aoa = parseFloat(sliders.aoa.value);
            const alt = parseFloat(sliders.alt.value);

            // 値の表示更新
            displays.speed.innerText = speed;
            displays.aoa.innerText = aoa;
            displays.alt.innerText = alt;

            // 物理計算
            const rho = 1.225 * Math.exp(-alt / 8500);
            let cl = 0.2 + (aoa * 0.1);
            let isStalled = false;

            if (aoa > 15) { 
                cl = 0.3; // 失速
                isStalled = true;
                displays.warning.style.display = 'block';
            } else {
                displays.warning.style.display = 'none';
            }
            if (aoa < -10) cl = -0.2;

            const vMs = speed / 3.6;
            const liftN = 0.5 * rho * Math.pow(vMs, 2) * wingArea * cl;
            const liftKg = Math.max(0, liftN / 9.81);

            displays.rho.innerText = rho.toFixed(3);
            displays.cl.innerText = cl.toFixed(2);
            displays.lift.innerText = Math.round(liftKg).toLocaleString();

            // --- 描画処理 ---
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            // 1. 背景のグリッドや気流の速度感
            const flowSpeed = (speed / 300) * 8 + 1;

            // 2. 流線（空気の流れ）の描画
            ctx.lineWidth = 2;
            particles.forEach(p => {
                p.x += flowSpeed;
                if (p.x > canvas.width) {
                    p.x = 0;
                    p.y = Math.random() * canvas.height;
                }

                ctx.beginPath();
                // 翼（中央：300, 200）の近くを通るときの気流の変化
                let currentY = p.y;
                if (p.x > 150 && p.x < 450) {
                    const distToWing = p.y - 200;
                    if (Math.abs(distToWing) < 100) {
                        // 迎え角に応じた気流の曲がり
                        if (isStalled) {
                            // 失速時は翼の後ろで気流が乱れる（ランダム振動）
                            if (p.x > 300) currentY += (Math.random() - 0.5) * 15 + (aoa * 0.5);
                        } else {
                            // 通常時は翼に沿って綺麗に曲がる（ダウンウォッシュ）
                            const influence = Math.sin((p.x - 150) / 300 * Math.PI);
                            currentY += influence * (aoa * 2);
                        }
                    }
                }
                
                ctx.strokeStyle = isStalled && p.x > 300 && Math.abs(p.y - 200) < 60 ? 'rgba(239, 68, 68, 0.4)' : 'rgba(2, 132, 199, 0.3)';
                ctx.arc(p.x, currentY, 2, 0, Math.PI * 2);
                ctx.stroke();
            });

            // 3. 翼の描画（中央に配置、迎え角に応じて回転）
            ctx.save();
            ctx.translate(300, 200);
            ctx.rotate(-aoa * Math.PI / 180); // 航空力学の迎え角に合わせて回転

            // 翼の形（翼型）を描画
            ctx.beginPath();
            ctx.moveTo(-100, 0); // 翼の後端（トレリングエッジ）
            ctx.bezierCurveTo(-50, -40, 50, -40, 100, 0); // 翼の上面（アッパーキャンバー）
            ctx.bezierCurveTo(50, 10, -50, 10, -100, 0); // 翼の下面
            ctx.fillStyle = '#64748b';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#334155';
            ctx.stroke();

            // 4. 揚力ベクトルの矢印描画
            if (liftKg > 10) {
                ctx.restore(); // 回転をリセットして真上に矢印を向ける
                ctx.save();
                ctx.translate(300, 200);
                
                const arrowLength = Math.min(150, (liftKg / 10000) * 30); // 揚力の大きさに応じた長さ
                ctx.beginPath();
                ctx.moveTo(0, 0);
                ctx.lineTo(0, -arrowLength);
                // 矢印の頭
                ctx.lineTo(-8, -arrowLength + 10);
                ctx.moveTo(0, -arrowLength);
                ctx.lineTo(8, -arrowLength + 10);
                
                ctx.strokeStyle = '#10b981';
                ctx.lineWidth = 4;
                ctx.stroke();
            }
            ctx.restore();

            requestAnimationFrame(updateSimulation);
        }

        // イベントリスナーの登録
        Object.values(sliders).forEach(slider => slider.addEventListener('input', () => {}));
        
        // アニメーション開始
        updateSimulation();
    </script>
</body>
</html>
`;

// HTTPサーバーを起動
const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(htmlContent);
});

const PORT = 3000;
server.listen(PORT, () => {
    console.log(`==================================================`);
    console.log(`シミュレーターサーバーが起動しました。`);
    console.log(`ブラウザを開いて、以下のURLにアクセスしてください：`);
    console.log(`http://localhost:${PORT}`);
    console.log(`==================================================`);
    console.log(`終了するにはターミナルで Ctrl + C を押してください。`);
});