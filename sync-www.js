const fs = require('fs');
const path = require('path');

const srcDir = __dirname;
const destDir = path.join(__dirname, 'www');

if (!fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true });
}

const filesToCopy = [
    'index.html',
    'style.css',
    'app.js',
    'manifest.json',
    'sw.js',
    'dispatcher.html'
];

filesToCopy.forEach(file => {
    const src = path.join(srcDir, file);
    const dest = path.join(destDir, file);
    if (fs.existsSync(src)) {
        fs.copyFileSync(src, dest);
        console.log(`Copied ${file} -> www/${file}`);
    }
});

// Copy icons directory
const srcIcons = path.join(srcDir, 'icons');
const destIcons = path.join(destDir, 'icons');
if (fs.existsSync(srcIcons)) {
    if (!fs.existsSync(destIcons)) {
        fs.mkdirSync(destIcons, { recursive: true });
    }
    fs.readdirSync(srcIcons).forEach(file => {
        fs.copyFileSync(path.join(srcIcons, file), path.join(destIcons, file));
    });
    console.log('Copied icons/ -> www/icons/');
}

console.log('Sync to www completed successfully!');
