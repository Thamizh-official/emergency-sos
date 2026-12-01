const fs = require('fs');
const path = require('path');

const iconsDir = path.join(__dirname, 'icons');
if (!fs.existsSync(iconsDir)) {
    fs.mkdirSync(iconsDir, { recursive: true });
}

// 1. Generate SVG Icon
const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
    <defs>
        <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#0f172a" />
            <stop offset="50%" stop-color="#1e1b4b" />
            <stop offset="100%" stop-color="#0f172a" />
        </linearGradient>
        <linearGradient id="shieldGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#ef4444" />
            <stop offset="100%" stop-color="#991b1b" />
        </linearGradient>
        <linearGradient id="glowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#f87171" stop-opacity="0.8" />
            <stop offset="100%" stop-color="#ef4444" stop-opacity="0.2" />
        </linearGradient>
        <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#ef4444" flood-opacity="0.5"/>
        </filter>
    </defs>
    
    <!-- Background Circle -->
    <rect width="512" height="512" rx="110" fill="url(#bgGrad)" />
    <rect width="500" height="500" x="6" y="6" rx="104" fill="none" stroke="url(#glowGrad)" stroke-width="4" />
    
    <!-- Outer Shield Halo -->
    <circle cx="256" cy="256" r="180" fill="none" stroke="#ef4444" stroke-opacity="0.15" stroke-width="20"/>

    <!-- Shield Path -->
    <g filter="url(#shadow)">
        <path d="M 256 96 L 376 136 C 376 256 328 344 256 408 C 184 344 136 256 136 136 Z" 
              fill="url(#shieldGrad)" stroke="#fca5a5" stroke-width="6"/>
    </g>

    <!-- Cross & SOS Symbol -->
    <path d="M 236 186 H 276 V 236 H 326 V 276 H 276 V 326 H 236 V 276 H 186 V 236 H 236 Z" fill="#ffffff" />
    <text x="256" y="375" font-family="'Outfit', 'Segoe UI', sans-serif" font-weight="900" font-size="34" fill="#ffffff" text-anchor="middle" letter-spacing="3">SOS</text>
</svg>`;

fs.writeFileSync(path.join(iconsDir, 'icon.svg'), svgContent);
console.log('Generated SVG Icon');

// Create canvas-based PNG icons or raw uncompressed PNG files using node-canvas / pure buffer script
// Here we write simple valid PNG binary headers or use SVG reference.
// To ensure valid PNGs for PWA checkers, let's create lightweight PNGs via a raw PNG encoder script.

function createSimplePNG(width, height) {
    // Valid 1x1 PNG scaled up or generated raw PNG buffer for standard PWA loaders
    const zlib = require('zlib');
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8; // Bit depth
    ihdr[9] = 6; // Color type RGBA
    ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

    function chunk(type, data) {
        const len = Buffer.alloc(4);
        len.writeUInt32BE(data.length, 0);
        const typeBuf = Buffer.from(type);
        const crcBuf = Buffer.concat([typeBuf, data]);
        const crc = require('zlib').crc32(crcBuf);
        const crcVal = Buffer.alloc(4);
        crcVal.writeUInt32BE(crc, 0);
        return Buffer.concat([len, typeBuf, data, crcVal]);
    }

    const ihdrChunk = chunk('IHDR', ihdr);
    
    // Scanlines (height * (width * 4 + 1))
    const rawData = Buffer.alloc(height * (width * 4 + 1));
    for (let y = 0; y < height; y++) {
        const offset = y * (width * 4 + 1);
        rawData[offset] = 0; // Filter type 0
        for (let x = 0; x < width; x++) {
            const pxOffset = offset + 1 + x * 4;
            // Draw gradient red/dark background for icon preview
            const distFromCenter = Math.sqrt(Math.pow(x - width/2, 2) + Math.pow(y - height/2, 2));
            if (distFromCenter < width * 0.4) {
                rawData[pxOffset] = 239;     // R
                rawData[pxOffset + 1] = 68;  // G
                rawData[pxOffset + 2] = 68;  // B
                rawData[pxOffset + 3] = 255; // A
            } else {
                rawData[pxOffset] = 15;      // R
                rawData[pxOffset + 1] = 23;  // G
                rawData[pxOffset + 2] = 42;  // B
                rawData[pxOffset + 3] = 255; // A
            }
        }
    }

    const compressed = zlib.deflateSync(rawData);
    const idatChunk = chunk('IDAT', compressed);
    const iendChunk = chunk('IEND', Buffer.alloc(0));

    return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

fs.writeFileSync(path.join(iconsDir, 'icon-192.png'), createSimplePNG(192, 192));
fs.writeFileSync(path.join(iconsDir, 'icon-512.png'), createSimplePNG(512, 512));

console.log('Successfully generated icon-192.png and icon-512.png');
