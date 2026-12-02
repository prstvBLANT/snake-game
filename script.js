
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const scoreElement = document.getElementById("score");
const bestElement = document.getElementById("best");
const livesElement = document.getElementById("lives");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlaySubtitle = document.getElementById("overlaySubtitle");
const playBtn = document.getElementById("playBtn");
const pauseBtn = document.getElementById("pauseBtn");
const gameContainer = document.getElementById("gameContainer");

const telegram = window.Telegram?.WebApp;
telegram?.ready();
telegram?.expand();

// SETTINGS
const INITIAL_GRID = 22;
const MAX_GRID = 38;
const INITIAL_SPEED = 150;
const MAX_SPEED = 85;
const FADE_DURATION = 160;

const STARTING_LIVES = 3;
const CORE_SPEED_MIN = 1.15;
const CORE_SPEED_MAX = 1.8;
const CORE_HIT_RADIUS = 0.48;
const CORE_INVULNERABILITY = 900;

let GRID = INITIAL_GRID;
let cell = 0;

let snake = [];
let food = null;
let cores = [];
let fadingTails = [];
let hitEffects = [];

let direction = { x: 1, y: 0 };
let nextDirection = { x: 1, y: 0 };

let score = 0;
let displayedScore = 0;
let scoreAnimation = null;

let best = Number(localStorage.getItem("snakeBest")) || 0;

let speed = INITIAL_SPEED;
let accumulator = 0;
let lastTime = 0;

let running = false;
let paused = false;
let gameOver = false;
let dying = false;

let deathStart = 0;
let lives = STARTING_LIVES;
let lastCoreHit = 0;
let expansionLevel = 0;

bestElement.textContent = String(best).padStart(3, "0");

// SCORE

function animateScore() {
    if (scoreAnimation) {
        cancelAnimationFrame(scoreAnimation);
    }

    const startValue = displayedScore;
    const targetValue = score;
    const startTime = performance.now();
    const duration = 450;

    function frame(now) {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 4);

        displayedScore = Math.round(
            startValue + (targetValue - startValue) * eased
        );

        scoreElement.textContent = String(displayedScore).padStart(3, "0");

        if (progress < 1) {
            scoreAnimation = requestAnimationFrame(frame);
        } else {
            scoreAnimation = null;
        }
    }

    scoreAnimation = requestAnimationFrame(frame);
}

function updateLivesDisplay(hit = false) {
    const dots = livesElement.querySelectorAll(".life");

    dots.forEach((dot, index) => {
        dot.classList.toggle("lost", index >= lives);
    });

    if (hit) {
        livesElement.classList.remove("hit");
        void livesElement.offsetWidth;
        livesElement.classList.add("hit");

        setTimeout(() => {
            livesElement.classList.remove("hit");
        }, 400);
    }
}

function addScore(points) {
    score += points;
    animateScore();

    if (score > best) {
        best = score;
        localStorage.setItem("snakeBest", best);
        bestElement.textContent = String(best).padStart(3, "0");
    }

    updateDifficulty();
}

// DIFFICULTY AND PLATFORM EXPANSION

function updateDifficulty() {
    const newLevel = Math.floor(score / 200);
    const newGrid = Math.min(
        INITIAL_GRID + newLevel * 4,
        MAX_GRID
    );

    if (newGrid > GRID) {
        const oldGrid = GRID;
        GRID = newGrid;
        expansionLevel++;

        const ratio = GRID / oldGrid;

        cores.forEach(core => {
            core.x *= ratio;
            core.y *= ratio;
            core.vx *= ratio;
            core.vy *= ratio;
        });

        createCore();
        resizeCanvas();

        gameContainer.classList.remove("expanding");
        void gameContainer.offsetWidth;
        gameContainer.classList.add("expanding");

        setTimeout(() => {
            gameContainer.classList.remove("expanding");
        }, 850);

        telegram?.HapticFeedback?.impactOccurred("medium");
    }

    const speedLevel = Math.floor(score / 50);

    speed = Math.max(
        MAX_SPEED,
        INITIAL_SPEED - speedLevel * 5
    );
}

// CANVAS

function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();

    if (!rect.width) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    cell = rect.width / GRID;

    draw(performance.now());
}

window.addEventListener("resize", resizeCanvas);

// POSITIONS

function isPositionFree(x, y, extraDistance = 1.1) {
    if (
        snake.some(part =>
            Math.hypot(part.x - x, part.y - y) < extraDistance
        )
    ) return false;

    if (
        food &&
        Math.hypot(food.x - x, food.y - y) < 1
    ) return false;

    if (
        cores.some(core =>
            Math.hypot(core.x - x, core.y - y) < 1.5
        )
    ) return false;

    return true;
}

function randomPosition() {
    for (let attempt = 0; attempt < 500; attempt++) {
        const position = {
            x: Math.floor(Math.random() * GRID),
            y: Math.floor(Math.random() * GRID)
        };

        if (
            isPositionFree(
                position.x + 0.5,
                position.y + 0.5,
                1.2
            )
        ) {
            return position;
        }
    }

    return {
        x: Math.floor(GRID / 2),
        y: Math.floor(GRID / 2)
    };
}

function createFood() {
    food = randomPosition();
}

// MOVING CORES

function createCore() {
    const position = randomPosition();

    const angle = Math.random() * Math.PI * 2;

    const velocity =
        CORE_SPEED_MIN +
        Math.random() * (CORE_SPEED_MAX - CORE_SPEED_MIN);

    cores.push({
        x: position.x + 0.5,
        y: position.y + 0.5,

        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,

        born: performance.now(),
        phase: Math.random() * Math.PI * 2
    });
}

function moveCores(delta) {
    const seconds = Math.min(delta, 50) / 1000;

    cores.forEach(core => {
        core.x += core.vx * seconds;
        core.y += core.vy * seconds;

        const min = 0.55;
        const max = GRID - 0.55;

        if (core.x < min) {
            core.x = min;
            core.vx = Math.abs(core.vx);
        }

        if (core.x > max) {
            core.x = max;
            core.vx = -Math.abs(core.vx);
        }

        if (core.y < min) {
            core.y = min;
            core.vy = Math.abs(core.vy);
        }

        if (core.y > max) {
            core.y = max;
            core.vy = -Math.abs(core.vy);
        }
    });
}

function relocateCore(core) {
    const position = randomPosition();

    core.x = position.x + 0.5;
    core.y = position.y + 0.5;

    const angle = Math.random() * Math.PI * 2;

    const velocity =
        CORE_SPEED_MIN +
        Math.random() * (CORE_SPEED_MAX - CORE_SPEED_MIN);

    core.vx = Math.cos(angle) * velocity;
    core.vy = Math.sin(angle) * velocity;

    core.born = performance.now();
}

// CORE COLLISION

function checkCoreCollision(now) {
    if (
        !running ||
        dying ||
        !snake.length ||
        now - lastCoreHit < CORE_INVULNERABILITY
    ) return;

    const head = snake[0];

    const hitCore = cores.find(core => {
        const dx = head.x + 0.5 - core.x;
        const dy = head.y + 0.5 - core.y;

        return Math.hypot(dx, dy) <
            CORE_HIT_RADIUS + 0.35;
    });

    if (!hitCore) return;

    lastCoreHit = now;

    hitEffects.push({
        x: hitCore.x,
        y: hitCore.y,
        start: now
    });

    if (lives > 0) {
        lives--;

        updateLivesDisplay(true);
        relocateCore(hitCore);

        telegram?.HapticFeedback?.notificationOccurred("warning");
    } else {
        endGame();
    }
}

// START

function startGame() {
    GRID = INITIAL_GRID;

    snake = [
        { x: 10, y: 11 },
        { x: 9, y: 11 },
        { x: 8, y: 11 }
    ];

    direction = { x: 1, y: 0 };
    nextDirection = { x: 1, y: 0 };

    score = 0;
    displayedScore = 0;

    scoreElement.textContent = "000";

    if (scoreAnimation) {
        cancelAnimationFrame(scoreAnimation);
    }

    scoreAnimation = null;

    speed = INITIAL_SPEED;
    accumulator = 0;
    lastTime = 0;

    fadingTails = [];
    hitEffects = [];
    cores = [];

    lives = STARTING_LIVES;
    lastCoreHit = 0;
    expansionLevel = 0;

    updateLivesDisplay();

    running = true;
    paused = false;
    gameOver = false;
    dying = false;

    deathStart = 0;

    createFood();

    overlay.classList.add("hidden");
    pauseBtn.style.opacity = "1";

    resizeCanvas();
}

// SNAKE MOVEMENT

function update() {
    direction = { ...nextDirection };

    const head = {
        x: snake[0].x + direction.x,
        y: snake[0].y + direction.y
    };

    // TELEPORT WALLS

    if (head.x < 0) head.x = GRID - 1;
    if (head.x >= GRID) head.x = 0;

    if (head.y < 0) head.y = GRID - 1;
    if (head.y >= GRID) head.y = 0;

    const eating =
        head.x === food.x &&
        head.y === food.y;

    const body = eating ? snake : snake.slice(0, -1);

    // SELF COLLISION

    if (
        body.some(part =>
            part.x === head.x && part.y === head.y
        )
    ) {
        endGame();
        return;
    }

    // TAIL FADE

    if (!eating) {
        const tail = snake[snake.length - 1];

        fadingTails.push({
            x: tail.x,
            y: tail.y,
            start: performance.now()
        });

        snake.pop();
    }

    snake.unshift(head);

    // FOOD

    if (eating) {
        addScore(10);
        createFood();

        telegram?.HapticFeedback?.impactOccurred("light");
    }
}

// GAME OVER

function endGame() {
    if (dying || gameOver) return;

    running = false;
    dying = true;

    deathStart = performance.now();

    fadingTails = [];

    telegram?.HapticFeedback?.notificationOccurred("error");
}

function finishDeathAnimation() {
    dying = false;
    gameOver = true;

    overlayTitle.textContent = "GAME OVER";
    overlaySubtitle.textContent = `Твой результат: ${score} очков`;

    playBtn.textContent = "Играть снова";

    overlay.classList.remove("hidden");
}

// PAUSE

function togglePause() {
    if (!running && !paused) return;

    paused = !paused;

    if (paused) {
        running = false;

        overlayTitle.textContent = "ПАУЗА";
        overlaySubtitle.textContent = "Игра приостановлена";
        playBtn.textContent = "Продолжить";

        overlay.classList.remove("hidden");
    } else {
        running = true;
        lastTime = 0;

        overlay.classList.add("hidden");
    }
}

playBtn.addEventListener("click", () => {
    if (paused) {
        paused = false;
        running = true;
        lastTime = 0;

        overlay.classList.add("hidden");
        return;
    }

    startGame();
});

pauseBtn.addEventListener("click", togglePause);

// CONTROLS

function changeDirection(name) {
    if (!running) return;

    const directions = {
        up: { x: 0, y: -1 },
        down: { x: 0, y: 1 },
        left: { x: -1, y: 0 },
        right: { x: 1, y: 0 }
    };

    const target = directions[name];

    if (!target) return;

    if (
        target.x === -nextDirection.x &&
        target.y === -nextDirection.y
    ) return;

    nextDirection = target;
}

document.querySelectorAll(".direction").forEach(button => {
    button.addEventListener("click", () => {
        changeDirection(button.dataset.dir);
    });
});

// KEYBOARD

document.addEventListener("keydown", event => {
    const keys = {
        ArrowUp: "up",
        ArrowDown: "down",
        ArrowLeft: "left",
        ArrowRight: "right",
        w: "up",
        s: "down",
        a: "left",
        d: "right"
    };

    if (keys[event.key]) {
        event.preventDefault();
        changeDirection(keys[event.key]);
    }

    if (
        event.code === "Space" ||
        event.key === "Escape"
    ) {
        event.preventDefault();
        togglePause();
    }
});

// SWIPE

let touchStartX = 0;
let touchStartY = 0;

canvas.addEventListener("touchstart", event => {
    const touch = event.changedTouches[0];

    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
}, { passive: true });

canvas.addEventListener("touchend", event => {
    const touch = event.changedTouches[0];

    const dx = touch.clientX - touchStartX;
    const dy = touch.clientY - touchStartY;

    if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;

    if (Math.abs(dx) > Math.abs(dy)) {
        changeDirection(dx > 0 ? "right" : "left");
    } else {
        changeDirection(dy > 0 ? "down" : "up");
    }
}, { passive: true });

// DRAW HELPERS

function roundedRect(x, y, width, height, radius) {
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
}

// DRAW GRID

function drawGrid(size) {
    ctx.strokeStyle = "rgba(255,255,255,0.025)";
    ctx.lineWidth = 0.5;

    for (let i = 1; i < GRID; i++) {
        ctx.beginPath();
        ctx.moveTo(i * cell, 0);
        ctx.lineTo(i * cell, size);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, i * cell);
        ctx.lineTo(size, i * cell);
        ctx.stroke();
    }
}

// DRAW FOOD

function drawFood(time) {
    if (!food) return;

    const pulse = 0.88 + Math.sin(time / 250) * 0.12;
    const size = cell * 0.34 * pulse;

    ctx.save();

    ctx.shadowColor = "#438dff";
    ctx.shadowBlur = 14 * pulse;
    ctx.fillStyle = "#438dff";

    roundedRect(
        food.x * cell + (cell - size) / 2,
        food.y * cell + (cell - size) / 2,
        size,
        size,
        size / 2
    );

    ctx.restore();
}

// DRAW CORES

function drawCores(time) {
    cores.forEach(core => {
        const pulse =
            0.9 + Math.sin(time / 260 + core.phase) * 0.1;

        const radius = cell * 0.31 * pulse;

        const x = core.x * cell;
        const y = core.y * cell;

        const appear = Math.min(
            (time - core.born) / 350,
            1
        );

        ctx.save();

        ctx.globalAlpha = Math.max(0, appear);

        ctx.shadowColor = "#54d9ff";
        ctx.shadowBlur = 17 * pulse;
        ctx.fillStyle = "#54d9ff";

        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.fillStyle = "rgba(225,250,255,.9)";

        ctx.beginPath();
        ctx.arc(
            x - radius * 0.22,
            y - radius * 0.22,
            radius * 0.27,
            0,
            Math.PI * 2
        );
        ctx.fill();

        ctx.restore();
    });
}

// HIT EFFECTS

function drawHitEffects(time) {
    hitEffects = hitEffects.filter(effect => {
        const progress = (time - effect.start) / 420;

        if (progress >= 1) return false;

        ctx.save();

        ctx.globalAlpha = 1 - progress;
        ctx.strokeStyle = "#a8edff";
        ctx.lineWidth = 2;

        ctx.shadowColor = "#54d9ff";
        ctx.shadowBlur = 12;

        ctx.beginPath();

        ctx.arc(
            effect.x * cell,
            effect.y * cell,
            cell * (0.35 + progress * 1.1),
            0,
            Math.PI * 2
        );

        ctx.stroke();
        ctx.restore();

        return true;
    });
}

// TAIL FADE

function drawFadingTails(time) {
    fadingTails = fadingTails.filter(tail => {
        const progress = (time - tail.start) / FADE_DURATION;

        if (progress >= 1) return false;

        ctx.save();

        ctx.globalAlpha = 1 - progress;
        ctx.fillStyle = "#438dff";

        const padding = 2.2;

        roundedRect(
            tail.x * cell + padding,
            tail.y * cell + padding,
            cell - padding * 2,
            cell - padding * 2,
            4
        );

        ctx.restore();

        return true;
    });
}

// DRAW SNAKE

function drawSnake() {
    snake.forEach((part, index) => {
        const padding = index === 0 ? 1.5 : 2.2;

        ctx.save();

        if (index === 0) {
            ctx.fillStyle = "#69a8ff";
            ctx.shadowColor = "rgba(67,141,255,0.55)";
            ctx.shadowBlur = 12;
        } else {
            ctx.fillStyle = "#438dff";
            ctx.globalAlpha = Math.max(
                0.35,
                1 - index * 0.025
            );
        }

        roundedRect(
            part.x * cell + padding,
            part.y * cell + padding,
            cell - padding * 2,
            cell - padding * 2,
            index === 0 ? 5 : 4
        );

        ctx.restore();
    });
}

// DEATH ANIMATION

function drawDeath(time) {
    const elapsed = time - deathStart;

    const shrinkDuration = 1100;
    const totalDuration = 1800;

    const colorProgress = Math.min(elapsed / 500, 1);

    const red = Math.round(67 + (145 - 67) * colorProgress);
    const green = Math.round(141 + (151 - 141) * colorProgress);
    const blue = Math.round(255 + (160 - 255) * colorProgress);

    const gray = `rgb(${red}, ${green}, ${blue})`;

    snake.forEach((part, index) => {
        const tailIndex = snake.length - 1 - index;
        const segmentStart = tailIndex * 35;

        const progress = Math.max(
            0,
            Math.min((elapsed - segmentStart) / 650, 1)
        );

        if (progress >= 1) return;

        const padding = index === 0 ? 1.5 : 2.2;
        const originalSize = cell - padding * 2;

        const scale = 1 - progress;
        const currentSize = originalSize * scale;
        const offset = (cell - currentSize) / 2;

        ctx.save();

        ctx.fillStyle = gray;
        ctx.globalAlpha = 1 - progress;

        roundedRect(
            part.x * cell + offset,
            part.y * cell + offset,
            currentSize,
            currentSize,
            Math.max(1, 4 * scale)
        );

        ctx.restore();
    });

    if (elapsed >= totalDuration) {
        finishDeathAnimation();
    }
}

// MAIN DRAW

function draw(time = 0) {
    if (!cell) return;

    const size = canvas.getBoundingClientRect().width;

    ctx.clearRect(0, 0, size, size);

    drawGrid(size);
    drawFood(time);
    drawCores(time);
    drawHitEffects(time);

    if (dying) {
        drawDeath(time);
        return;
    }

    drawFadingTails(time);
    drawSnake();
}

// GAME LOOP

function gameLoop(timestamp) {
    if (!lastTime) lastTime = timestamp;

    const delta = Math.min(timestamp - lastTime, 100);
    lastTime = timestamp;

    if (running) {
        moveCores(delta);

        accumulator += delta;

        while (accumulator >= speed) {
            update();
            accumulator -= speed;

            if (!running) break;
        }

        checkCoreCollision(timestamp);
    }

    draw(timestamp);

    requestAnimationFrame(gameLoop);
}

// INITIALIZATION

resizeCanvas();

overlayTitle.textContent = "SNAKE";

overlaySubtitle.textContent =
    "Минимум отвлечений. Максимум концентрации.";

playBtn.textContent = "Начать игру";

updateLivesDisplay();

requestAnimationFrame(gameLoop);
