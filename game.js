const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

// Game Constants
const GRID_COLS = 9;
const GRID_ROWS = 6; // Increased to 6
const TILE_SIZE = 100; // Approximate, will calculate dynamically
const GRID_OFFSET_X = 250; // Space for sidebar/padding
const GRID_OFFSET_Y = 100; // Space for top bar

// Assets
const assets = {
    background: new Image(),
    plants: {
        garlic: new Image(),
        cross: new Image(),
        holy: new Image(),
        cherry: new Image(),
        rose: new Image(),
        samambaia: new Image()
    },
    vampires: {
        fledgling: new Image(),
        bat: new Image(),
        elder: new Image(),
        boss: new Image()
    },
    projectiles: {
        garlic: new Image(),
        holy: new Image(),
        thorn: new Image()
    },
    sun: new Image()
};

assets.background.src = 'assets/game_background.svg';
assets.plants.garlic.src = 'assets/plant_garlic_blaster.svg';
assets.plants.cross.src = 'assets/plant_cross_wall.svg';
assets.plants.holy.src = 'assets/plant_holy_water_lobber.svg';
assets.plants.cherry.src = 'assets/plant_cherry_bomb.svg';
assets.plants.rose.src = 'assets/plant_rose.svg';
assets.plants.samambaia.src = 'assets/plant_samambaia.svg';
assets.vampires.fledgling.src = 'assets/vampire_fledgling.svg';
assets.vampires.bat.src = 'assets/vampire_bat_swarm.svg';
assets.vampires.elder.src = 'assets/vampire_elder.svg';
assets.vampires.boss.src = 'assets/vampire_boss.svg';
assets.projectiles.garlic.src = 'assets/projectile_garlic.svg';
assets.projectiles.holy.src = 'assets/projectile_holy_water.svg';
assets.projectiles.thorn.src = 'assets/projectile_thorn.svg';
assets.sun.src = 'assets/sun_icon.svg';

// Audio System
const audio = {
    normal: new Audio('assets/music_normal.mp3'),
    suspense: new Audio('assets/music_suspense.mp3'),
    current: null
};
audio.normal.loop = true;
audio.suspense.loop = true;

function updateAudio() {
    // Check for danger (1 life remaining)
    let target = gameState.lives <= 1 ? audio.suspense : audio.normal;

    if (audio.current !== target) {
        if (audio.current) audio.current.pause();
        audio.current = target;
        // audio.current.play().catch(e => console.log("Audio play failed (user interaction needed)"));
    }
}

// Game State
let gameState = {
    suns: 1000,
    score: 0,
    lives: 3,
    gameOver: false,
    grid: [], // 2D array of plants
    projectiles: [],
    vampires: [],
    fallingSuns: [],
    frame: 0,
    selectedPlant: null,
    spawnRate: 150, // Frames between spawns
    difficulty: 'medium'
};

const difficultySettings = {
    easy: { spawnRateMod: 1.5, speedMod: 0.5 },   // Slower spawns, slower enemies
    medium: { spawnRateMod: 1.0, speedMod: 1.0 }, // Normal
    hard: { spawnRateMod: 0.8, speedMod: 1.2 }    // Faster spawns, faster enemies
};

// Classes
class Plant {
    constructor(x, y, type) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.width = 80;
        this.height = 80;
        this.health = 100;
        this.timer = 0;

        if (type === 'cross') this.health = 400;
        if (type === 'holy') this.attackSpeed = 120; // Slow
        else if (type === 'rose') this.attackSpeed = 720; // Very Slow (12s)
        else this.attackSpeed = 60; // Normal
    }

    draw() {
        let img = assets.plants[this.type];
        ctx.drawImage(img, this.x + 10, this.y + 10, this.width, this.height);

        // Health bar
        ctx.fillStyle = 'red';
        ctx.fillRect(this.x + 10, this.y, this.width, 5);
        ctx.fillStyle = 'green';
        ctx.fillRect(this.x + 10, this.y, this.width * (this.health / (this.type === 'cross' ? 400 : 100)), 5);
    }

    update() {
        this.timer++;

        if (this.type === 'cherry') {
            if (this.timer > 90) { // 1.5 seconds
                this.explode();
            }
            return;
        }

        if (this.type === 'garlic' || this.type === 'holy' || this.type === 'rose') {
            // Check for enemies in row
            let row = Math.floor((this.y - GRID_OFFSET_Y) / TILE_SIZE);
            let enemyInRow = gameState.vampires.some(v => {
                let vRow = Math.floor((v.y - GRID_OFFSET_Y) / TILE_SIZE);
                return vRow === row && v.x > this.x;
            });

            if (enemyInRow && this.timer % this.attackSpeed === 0) {
                this.shoot();
            }
        }
    }

    shoot() {
        let projType = 'garlic';
        if (this.type === 'holy') projType = 'holy';
        if (this.type === 'rose') projType = 'thorn';

        gameState.projectiles.push(new Projectile(this.x + 60, this.y + 20, projType));
    }

    explode() {
        // Explosion logic
        let centerCol = Math.floor((this.x - GRID_OFFSET_X) / TILE_SIZE);
        let centerRow = Math.floor((this.y - GRID_OFFSET_Y) / TILE_SIZE);

        // Visual effect (simple flash for now, maybe spawn a temporary object later)
        // For now, just damage

        for (let v of gameState.vampires) {
            let vCol = Math.floor((v.x - GRID_OFFSET_X + 40) / TILE_SIZE);
            let vRow = Math.floor((v.y - GRID_OFFSET_Y) / TILE_SIZE);

            if (Math.abs(vCol - centerCol) <= 1 && Math.abs(vRow - centerRow) <= 1) {
                v.health -= 500;
            }
        }

        // Remove self
        this.health = 0;
        gameState.grid[centerCol][centerRow] = null;
    }
}

class Vampire {
    constructor(row) {
        this.row = row;
        this.x = canvas.width;
        this.y = GRID_OFFSET_Y + row * TILE_SIZE;
        this.width = 80;
        this.height = 80;

        let diff = difficultySettings[gameState.difficulty];
        this.speed = 0.5 * diff.speedMod;

        this.health = 100;
        this.damage = 0.5;
        this.type = 'fledgling';

        // Randomize type based on score/difficulty
        let rand = Math.random();

        // Boss Spawn Logic
        if (gameState.score > 1000 && rand > 0.95) {
            this.type = 'boss';
            this.health = 30000; // 100x Elder (300)
            this.speed = 0.2 * diff.speedMod;
            this.damage = 5;
            this.width = 100; // Bigger
            this.height = 100;
        } else if (gameState.score > 500 && rand > 0.8) {
            this.type = 'elder';
            this.health = 300;
            this.speed = 0.3 * diff.speedMod;
            this.damage = 1;
        } else if (gameState.score > 200 && rand > 0.6) {
            this.type = 'bat';
            this.health = 60;
            this.speed = 1.2 * diff.speedMod;
        }
    }

    draw() {
        let img = assets.vampires[this.type];
        if (!img) img = assets.vampires.fledgling; // Fallback

        ctx.drawImage(img, this.x, this.y + 10, this.width, this.height);

        // Health bar
        ctx.fillStyle = 'red';
        ctx.fillRect(this.x, this.y, this.width, 5);
        ctx.fillStyle = 'green';

        let maxHealth = 100;
        if (this.type === 'bat') maxHealth = 60;
        if (this.type === 'elder') maxHealth = 300;
        if (this.type === 'boss') maxHealth = 30000;

        ctx.fillRect(this.x, this.y, this.width * (this.health / maxHealth), 5);
    }

    update() {
        // Move
        let blocked = false;
        // Check collision with plants
        let col = Math.floor((this.x - GRID_OFFSET_X + 40) / TILE_SIZE);
        let row = this.row;

        if (col >= 0 && col < GRID_COLS) {
            let plant = gameState.grid[col][row];
            if (plant) {
                if (this.x < plant.x + plant.width - 10) {
                    blocked = true;
                    plant.health -= this.damage;
                    if (plant.health <= 0) {
                        if (plant.type === 'samambaia') {
                            gameState.vampires.forEach(v => v.health = 0); // Kill all vampires safely
                        }
                        gameState.grid[col][row] = null;
                    }
                }
            }
        }

        if (!blocked) {
            this.x -= this.speed;
        }

        if (this.x < 0) {
            gameState.lives--;
            updateUI();
            return true; // Remove me
        }
        return false;
    }
}

class Projectile {
    constructor(x, y, type) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.width = 30;
        this.height = 30;
        this.speed = 5;
        this.damage = 20;

        if (type === 'holy') {
            this.damage = 40;
        }
        if (type === 'thorn') {
            this.damage = 15000; // Half boss HP
            this.width = 40;
            this.height = 40;
        }
    }

    draw() {
        let img = assets.projectiles[this.type];
        ctx.drawImage(img, this.x, this.y, this.width, this.height);
    }

    update() {
        this.x += this.speed;
        if (this.x > canvas.width) return true; // Remove

        // Collision with vampires
        for (let v of gameState.vampires) {
            if (this.x < v.x + v.width &&
                this.x + this.width > v.x &&
                this.y < v.y + v.height &&
                this.y + this.height > v.y) {

                v.health -= this.damage;
                return true; // Remove projectile
            }
        }
        return false;
    }
}

class FallingSun {
    constructor() {
        this.x = Math.random() * (canvas.width - 100) + 50;
        this.y = -50;
        this.targetY = Math.random() * (canvas.height - 200) + 100;
        this.width = 50;
        this.height = 50;
        this.speed = 2;
        this.life = 300; // Frames before disappearing
    }

    draw() {
        ctx.drawImage(assets.sun, this.x, this.y, this.width, this.height);
    }

    update() {
        if (this.y < this.targetY) {
            this.y += this.speed;
        } else {
            this.life--;
        }
        if (this.life <= 0) {
            gameState.suns += 25; // Auto collect
            updateUI();
            return true;
        }
        return false;
    }
}

// Initialization
function init() {
    canvas.width = 1024;
    canvas.height = 768; // Restored to original height

    // Init grid
    for (let x = 0; x < GRID_COLS; x++) {
        gameState.grid[x] = [];
        for (let y = 0; y < GRID_ROWS; y++) {
            gameState.grid[x][y] = null;
        }
    }

    // Event Listeners
    canvas.addEventListener('click', handleCanvasClick);
    window.addEventListener('resize', resizeGame);
    resizeGame(); // Initial scale

    // Expose for debug
    window.gameState = gameState;
    window.assets = assets;
}

function resizeGame() {
    const container = document.getElementById('game-container');
    const winW = window.innerWidth;
    const winH = window.innerHeight;
    const scale = Math.min(winW / 1024, winH / 768);

    container.style.transform = `scale(${scale})`;
    container.style.transformOrigin = 'top left';

    // Center it
    const width = 1024 * scale;
    const height = 768 * scale;
    container.style.left = `${(winW - width) / 2}px`;
    container.style.top = `${(winH - height) / 2}px`;
}

window.startGame = function (difficulty) {
    gameState.difficulty = difficulty;
    gameState.lives = 3;
    gameState.score = 0;
    gameState.suns = 5000; // Starting suns
    gameState.gameOver = false;
    gameState.vampires = [];
    gameState.projectiles = [];
    gameState.fallingSuns = [];

    // Reset Grid
    for (let x = 0; x < GRID_COLS; x++) {
        gameState.grid[x] = [];
        for (let y = 0; y < GRID_ROWS; y++) {
            gameState.grid[x][y] = null;
        }
    }

    let diff = difficultySettings[difficulty];
    gameState.spawnRate = Math.floor(300 * diff.spawnRateMod);

    document.getElementById('start-screen').classList.add('hidden');
    updateUI();

    // Try to start audio (might fail without user interaction, but click on button helps)
    if (audio.current) audio.current.play();
    else {
        audio.current = audio.normal;
        audio.current.play().catch(e => console.log("Audio play failed"));
    }

    requestAnimationFrame(gameLoop);
}

function updateUI() {
    document.getElementById('sun-amount').innerText = Math.floor(gameState.suns);
    document.getElementById('score').innerText = gameState.score;
    document.getElementById('lives').innerText = gameState.lives;

    if (gameState.lives <= 0 && !gameState.gameOver) {
        gameOver();
    }
}

function selectPlant(type, cost) {
    if (gameState.suns >= cost) {
        gameState.selectedPlant = { type, cost };
        // Highlight UI
        document.querySelectorAll('.plant-card').forEach(c => c.classList.remove('selected'));
        document.querySelector(`.plant-card[data-plant="${type}"]`).classList.add('selected');
    } else {
        // Feedback for not enough sun
        console.log("Not enough sun!");
    }
}

function handleCanvasClick(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    // Check sun clicks
    for (let i = gameState.fallingSuns.length - 1; i >= 0; i--) {
        let s = gameState.fallingSuns[i];
        if (x > s.x && x < s.x + s.width && y > s.y && y < s.y + s.height) {
            gameState.suns += 100; // Bonus for clicking
            gameState.fallingSuns.splice(i, 1);
            updateUI();
            return;
        }
    }

    // Check grid clicks
    if (gameState.selectedPlant) {
        if (x >= GRID_OFFSET_X && y >= GRID_OFFSET_Y) {
            let col = Math.floor((x - GRID_OFFSET_X) / TILE_SIZE);
            let row = Math.floor((y - GRID_OFFSET_Y) / TILE_SIZE);

            if (col >= 0 && col < GRID_COLS && row >= 0 && row < GRID_ROWS) {
                if (!gameState.grid[col][row]) {
                    // Place plant
                    gameState.grid[col][row] = new Plant(
                        GRID_OFFSET_X + col * TILE_SIZE,
                        GRID_OFFSET_Y + row * TILE_SIZE,
                        gameState.selectedPlant.type
                    );
                    gameState.suns -= gameState.selectedPlant.cost;
                    gameState.selectedPlant = null;
                    document.querySelectorAll('.plant-card').forEach(c => c.classList.remove('selected'));
                    updateUI();
                }
            }
        }
    }
}

function gameOver() {
    gameState.gameOver = true;
    document.getElementById('final-score').innerText = gameState.score;
    document.getElementById('game-over-screen').classList.remove('hidden');
}

// Start when images are loaded (simple check)
let loaded = 0;
const totalAssets = 13; // 1 bg, 5 plants, 4 vamps, 3 proj, 1 sun
function checkLoad() {
    loaded++;
    if (loaded === totalAssets) init();
}

// Attach load listeners
assets.background.onload = checkLoad;
Object.values(assets.plants).forEach(i => i.onload = checkLoad);
Object.values(assets.vampires).forEach(i => i.onload = checkLoad);
Object.values(assets.projectiles).forEach(i => i.onload = checkLoad);
assets.sun.onload = checkLoad;

// Fallback init if images cache or fail (for robustness in this env)
setTimeout(() => {
    if (loaded < totalAssets) {
        console.log("Force starting...");
        init();
    }
}, 2000);

function drawBackground() {
    const img = assets.background;
    // Calculate aspect ratios
    const canvasAspect = canvas.width / canvas.height;
    const imgAspect = img.width / img.height;

    let drawW, drawH, drawX, drawY;

    if (canvasAspect > imgAspect) {
        // Canvas is wider than image -> fit width
        drawW = canvas.width;
        drawH = canvas.width / imgAspect;
        drawX = 0;
        drawY = (canvas.height - drawH) / 2;
    } else {
        // Canvas is taller than image -> fit height
        drawH = canvas.height;
        drawW = canvas.height * imgAspect;
        drawY = 0;
        drawX = (canvas.width - drawW) / 2;
    }

    // If we want "cover" (fill screen), we reverse the logic:
    if (canvasAspect > imgAspect) {
        // Canvas wider -> match width means height is too small (gap). 
        // To cover, we must match width? No.
        // If canvas is 2:1 and image is 1:1. 
        // Match width (2) -> height becomes 2. Image is 2x2. Canvas is 2x1. Vertical crop. Correct.
        drawW = canvas.width;
        drawH = canvas.width / imgAspect;
        drawX = 0;
        drawY = (canvas.height - drawH) / 2;
    } else {
        // Canvas taller (1:2) and image 1:1.
        // Match height (2) -> width becomes 2. Image is 2x2. Canvas is 1x2. Horizontal crop. Correct.
        drawH = canvas.height;
        drawW = canvas.height * imgAspect;
        drawY = 0;
        drawX = (canvas.width - drawW) / 2;
    }

    ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

function gameLoop() {
    if (gameState.gameOver) return; // Stop loop if game over

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw Background
    drawBackground();

    gameState.frame++;

    updateAudio();

    // Spawn Suns (Infinite generation)
    if (gameState.frame % 200 === 0) {
        gameState.fallingSuns.push(new FallingSun());
    }

    // Spawn Vampires
    if (gameState.frame % gameState.spawnRate === 0) {
        let r = Math.floor(Math.random() * GRID_ROWS);
        gameState.vampires.push(new Vampire(r));

        // Increase difficulty over time
        if (gameState.spawnRate > 60) gameState.spawnRate--;
    }

    // Update & Draw Plants
    for (let x = 0; x < GRID_COLS; x++) {
        for (let y = 0; y < GRID_ROWS; y++) {
            let p = gameState.grid[x][y];
            if (p) {
                p.update();
                p.draw();
            }
        }
    }

    // Update & Draw Vampires
    for (let i = gameState.vampires.length - 1; i >= 0; i--) {
        let v = gameState.vampires[i];
        if (!v) continue; // Safety check
        if (v.health <= 0) {
            gameState.score += 10;
            gameState.vampires.splice(i, 1);
            updateUI();
            continue;
        }
        if (v.update()) { // Returns true if reached end
            gameState.vampires.splice(i, 1);
        } else {
            v.draw();
        }
    }

    // Update & Draw Projectiles
    for (let i = gameState.projectiles.length - 1; i >= 0; i--) {
        let p = gameState.projectiles[i];
        if (p.update()) {
            gameState.projectiles.splice(i, 1);
        } else {
            p.draw();
        }
    }

    // Update & Draw Suns
    for (let i = gameState.fallingSuns.length - 1; i >= 0; i--) {
        let s = gameState.fallingSuns[i];
        if (s.update()) {
            gameState.fallingSuns.splice(i, 1);
        } else {
            s.draw();
        }
    }

    requestAnimationFrame(gameLoop);
}

window.restartGame = function () {
    document.getElementById('game-over-screen').classList.add('hidden');
    document.getElementById('start-screen').classList.remove('hidden');
    // Reset state partially so it doesn't crash if loop tries to run
    gameState.gameOver = false;
    gameState.vampires = [];
    gameState.projectiles = [];
    gameState.fallingSuns = [];
    gameState.grid = [];
    for (let x = 0; x < GRID_COLS; x++) {
        gameState.grid[x] = [];
        for (let y = 0; y < GRID_ROWS; y++) {
            gameState.grid[x][y] = null;
        }
    }

    // Clear and redraw background immediately
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawBackground();
}
