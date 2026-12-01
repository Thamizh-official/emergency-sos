// GUARDIANSOS BACKEND SERVER
const express = require('express');
const cors = require('cors');
const path = require('path');
const axios = require('axios');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and JSON parsing (supporting large payloads for base64 images/audio)
app.use(cors());
app.use(express.json({ limit: '20mb' }));

// Force no caching during live updates
app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    next();
});

// Cache purge helper for connected mobile clients (under /api/ to bypass service worker interception)
app.get('/api/reset-cache', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html><body>
        <h3>Updating GuardianSOS...</h3>
        <script>
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.getRegistrations().then(regs => {
                    return Promise.all(regs.map(r => r.unregister()));
                }).then(() => {
                    return caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k))));
                }).then(() => {
                    window.location.replace('/');
                });
            } else {
                window.location.replace('/');
            }
        </script>
        </body></html>
    `);
});

// Serve static frontend files
app.use(express.static(__dirname));

// In-memory Database for Active Incident Alerts
let activeAlerts = [];
let nextAlertId = 1;

// Helper: Get Gemini API Key
const getApiKey = () => process.env.GEMINI_API_KEY || '';

// Mock AI Engine for Heuristic Local Fallbacks (Runs if no API Key provided or API fails)
const getLocalMockResponse = (message) => {
    const msg = message.toLowerCase();
    
    if (msg.includes('fire') || msg.includes('smoke') || msg.includes('burning')) {
        return JSON.stringify({
            category: "FIRE EMERGENCY",
            severity: "CRITICAL",
            guidance: [
                "Evacuate the area immediately. Do not stop to gather personal belongings.",
                "Stay low to the ground to avoid inhaling toxic smoke.",
                "Before opening any door, touch it with the back of your hand. If it is hot, do not open it.",
                "If clothes catch fire: Stop, Drop, and Roll.",
                "Call 911 or emergency services immediately once you are in a safe zone."
            ],
            summary: "Active fire or smoke condition reported. Immediate evacuation advised."
        });
    }
    
    if (msg.includes('follow') || msg.includes('stalk') || msg.includes('chase') || msg.includes('stranger') || msg.includes('attack') || msg.includes('threat')) {
        return JSON.stringify({
            category: "SECURITY THREAT",
            severity: "HIGH",
            guidance: [
                "Move immediately to a well-lit, public space (e.g. grocery store, gas station).",
                "Do not head towards your home. You do not want the threat to know where you live.",
                "Keep your phone in your hand. Double press power button or use GuardianSOS shortcuts.",
                "Call someone or pretend to be on a loud call stating your exact location.",
                "If cornered, shout 'FIRE!' rather than 'HELP' — it attracts more bystander attention."
            ],
            summary: "Potential physical security threat. Suspicious activity or stalker reported."
        });
    }
    
    if (msg.includes('heart') || msg.includes('chest pain') || msg.includes('breath') || msg.includes('stroke') || msg.includes('unconscious') || msg.includes('injury') || msg.includes('bleed') || msg.includes('pain') || msg.includes('fall')) {
        return JSON.stringify({
            category: "MEDICAL EMERGENCY",
            severity: "CRITICAL",
            guidance: [
                "Sit or lie down in a comfortable position. Rest and avoid physical exertion.",
                "If chest pain is present and user is conscious, ask if they have aspirin or prescribed cardiac medication.",
                "Apply direct, firm pressure on any active bleeding wounds with a clean cloth.",
                "Do not attempt to move the user if a spinal or neck injury is suspected.",
                "Unlock your front door so emergency responders can enter immediately."
            ],
            summary: "Medical emergency reported. User requires urgent medical attention."
        });
    }
    
    if (msg.includes('panic') || msg.includes('anxiety') || msg.includes('scared') || msg.includes('worry') || msg.includes('breathe') || msg.includes('stress')) {
        return JSON.stringify({
            category: "ANXIETY / PANIC ATTACK",
            severity: "MEDIUM",
            guidance: [
                "Acknowledge that this feeling is temporary and you are in a safe environment.",
                "Click the '🧘 Calming Breathing Guide' button to start box breathing exercises.",
                "Focus on your immediate surroundings: name 5 things you can see, 4 you can touch, 3 you can hear.",
                "Slow down your breathing. Inhale slowly through your nose and exhale double length through mouth.",
                "Remember, help is readily accessible via the SOS button if your condition worsens."
            ],
            summary: "Panic/anxiety episode. User is seeking calming assistance."
        });
    }

    // Default Fallback
    return JSON.stringify({
        category: "GENERAL ASSISTANCE / UNCLASSIFIED THREAT",
        severity: "HIGH",
        guidance: [
            "Assess your surroundings for immediate dangers.",
            "If in danger, trigger the SOS button on the home screen immediately.",
            "Stay in a populated, safe area if possible.",
            "Ensure your mobile phone battery is conserved. Avoid unnecessary apps.",
            "Prepare to share your live GPS location link with emergency contacts."
        ],
        summary: "Emergency reported. Category undetermined. Precautionary monitoring active."
    });
};

// API: Check status of API Key
app.get('/api/ai/status', (req, res) => {
    res.json({ hasApiKey: getApiKey().length > 0 });
});

// API: Chat proxy with Gemini API
app.post('/api/ai/chat', async (req, res) => {
    const { message, context } = req.body;
    const apiKey = getApiKey();

    if (!apiKey) {
        // Fallback to local mock engine
        console.log("[AI Server] No API Key. Using local mock engine.");
        return res.json({ result: getLocalMockResponse(message) });
    }

    try {
        const systemPrompt = `You are the GuardianSOS AI Emergency Safety Responder. You provide rapid safety guidance and triage emergencies.
You must return a raw JSON object with precisely these fields:
1. "category": String representing the emergency category (e.g. "MEDICAL EMERGENCY", "SECURITY THREAT", "FIRE EMERGENCY", etc.)
2. "severity": String representing threat level ("CRITICAL", "HIGH", "MEDIUM", "LOW")
3. "guidance": Array of 4-5 short, highly actionable step-by-step instructions.
4. "summary": A 1-sentence concise description of the incident for first responders.

Current context: User Medical ID: ${JSON.stringify(context || {})}.
Input message to analyze: "${message}"

Do not include markdown blocks like \`\`\`json in your response. Return ONLY the plain JSON object.`;

        const response = await axios.post(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
            {
                contents: [{ parts: [{ text: systemPrompt }] }]
            }
        );

        let resultText = response.data.candidates[0].content.parts[0].text.trim();
        // Strip markdown backticks if Gemini accidentally includes them
        resultText = resultText.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
        res.json({ result: resultText });
    } catch (error) {
        console.error("Gemini API Error:", error.message);
        // Fallback
        res.json({ result: getLocalMockResponse(message) });
    }
});

// API: Vision proxy with Gemini API (Analyze Image)
app.post('/api/ai/vision', async (req, res) => {
    const { base64Image, context } = req.body;
    const apiKey = getApiKey();

    if (!apiKey) {
        console.log("[AI Server] No API Key for Vision. Using mock response.");
        return res.json({
            result: JSON.stringify({
                category: "VISUAL ASSESSMENT",
                severity: "HIGH",
                summary: "Demo Mode: Incident image uploaded. AI detects potential emergency hazard based on context.",
                guidance: [
                    "Keep a safe distance from any visual hazard or fire.",
                    "Capture more details if safe, but do not put yourself in danger.",
                    "Prepare to share the scene photo with emergency services.",
                    "Verify if there are injured persons nearby needing immediate aid."
                ]
            })
        });
    }

    try {
        // Extract content type and clean base64 data
        const matches = base64Image.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
        if (!matches || matches.length !== 3) {
            return res.status(400).json({ error: "Invalid image format" });
        }
        
        const mimeType = matches[1];
        const imageData = matches[2];

        const promptText = `Analyze this emergency incident scene photo.
Return a raw JSON object with:
1. "category": Incident classification (e.g. "VEHICLE ACCIDENT", "KITCHEN FIRE", "FLOODING", "ASSAULT SCENE", etc.)
2. "severity": Threat level ("CRITICAL", "HIGH", "MEDIUM", "LOW")
3. "summary": A 1-sentence description of the visual emergency.
4. "guidance": Array of 3-4 specific emergency actions based on the hazard.

Return ONLY the plain JSON object. No markdown.`;

        const response = await axios.post(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
            {
                contents: [
                    {
                        parts: [
                            { text: promptText },
                            {
                                inlineData: {
                                    mimeType: mimeType,
                                    data: imageData
                                }
                            }
                        ]
                    }
                ]
            }
        );

        let resultText = response.data.candidates[0].content.parts[0].text.trim();
        resultText = resultText.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
        res.json({ result: resultText });
    } catch (error) {
        console.error("Gemini Vision Error:", error.message);
        res.status(500).json({ error: "Failed to analyze image with AI" });
    }
});

// API: Audio proxy with Gemini API (Analyze Audio File)
app.post('/api/ai/audio', async (req, res) => {
    const { base64Audio, context } = req.body;
    const apiKey = getApiKey();

    if (!apiKey) {
        console.log("[AI Server] No API Key for Audio. Using mock response.");
        return res.json({
            result: JSON.stringify({
                category: "AUDIO ASSESSMENT",
                severity: "HIGH",
                summary: "Demo Mode: Ambient audio recorded. Audio signal displays potential screaming or high stress level.",
                guidance: [
                    "Escape noisy areas if a threat is causing the disturbance.",
                    "If you are unable to speak, keep the line open silently so responders can listen.",
                    "Move to a quiet area to speak with emergency dispatch if safe.",
                    "Trigger the silent alarm shortcut (Ctrl+Shift+S) if speech is dangerous."
                ]
            })
        });
    }

    try {
        const matches = base64Audio.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
        if (!matches || matches.length !== 3) {
            return res.status(400).json({ error: "Invalid audio format" });
        }
        
        const mimeType = matches[1];
        const audioData = matches[2];

        const promptText = `Analyze this 5-second ambient audio recording of an emergency situation. Listen for sounds of distress like screaming, coughing, fire alarms, glass breaking, gunshots, or weather disasters.
Return a raw JSON object with:
1. "category": Classification (e.g. "DISTRESS VOICES", "ALARM DETECTED", "SUDDEN CRASH", "QUIET SCENE", etc.)
2. "severity": Threat level ("CRITICAL", "HIGH", "MEDIUM", "LOW")
3. "summary": A 1-sentence summary of the environment sounds detected.
4. "guidance": Array of 3-4 specific emergency actions based on the audio environment.

Return ONLY the plain JSON object. No markdown.`;

        const response = await axios.post(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`,
            {
                contents: [
                    {
                        parts: [
                            { text: promptText },
                            {
                                inlineData: {
                                    mimeType: mimeType,
                                    data: audioData
                                }
                            }
                        ]
                    }
                ]
            }
        );

        let resultText = response.data.candidates[0].content.parts[0].text.trim();
        resultText = resultText.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
        res.json({ result: resultText });
    } catch (error) {
        console.error("Gemini Audio Error:", error.message);
        res.status(500).json({ error: "Failed to analyze audio with AI" });
    }
});

// API: Register an active SOS Emergency Alert
app.post('/api/alerts', (req, res) => {
    const { name, phone, coordinates, accuracy, medicalId, contacts, aiContext } = req.body;
    
    // Check if user already has an active alert, update it; otherwise create a new one
    let alert = activeAlerts.find(a => a.phone === phone);
    
    if (alert) {
        alert.coordinates = coordinates;
        alert.accuracy = accuracy;
        alert.aiContext = aiContext || alert.aiContext;
        alert.lastUpdated = new Date().toISOString();
        console.log(`[Alert System] Updated Alert #${alert.id} for user ${name}`);
    } else {
        alert = {
            id: nextAlertId++,
            name: name || "Emergency User",
            phone: phone || "Unknown Phone",
            coordinates: coordinates || { lat: 0, lng: 0 },
            accuracy: accuracy || 0,
            medicalId: medicalId || {},
            contacts: contacts || [],
            aiContext: aiContext || null,
            status: "Broadcasting", // Broadcasting, Dispatched, Resolved
            timestamp: new Date().toISOString(),
            lastUpdated: new Date().toISOString()
        };
        activeAlerts.push(alert);
        console.log(`[Alert System] Created Alert #${alert.id} for user ${name}`);
    }
    
    res.json({ success: true, alertId: alert.id, alert });
});

// API: Retrieve all active emergency alerts for Dispatcher Console
app.get('/api/alerts', (req, res) => {
    res.json({ alerts: activeAlerts });
});

// API: Update alert status (e.g. resolve alert)
app.post('/api/alerts/:id/status', (req, res) => {
    const id = parseInt(req.params.id);
    const { status } = req.body;
    
    const alert = activeAlerts.find(a => a.id === id);
    if (!alert) {
        return res.status(404).json({ error: "Alert not found" });
    }
    
    alert.status = status;
    alert.lastUpdated = new Date().toISOString();
    
    if (status === "Resolved") {
        // We can keep it in DB but set as resolved, or clean it up. Let's keep it but mark it resolved
        // or filter it out to prevent cluttering dispatcher.
        console.log(`[Alert System] Alert #${id} marked as RESOLVED/SAFE.`);
    } else {
        console.log(`[Alert System] Alert #${id} status updated to: ${status}`);
    }
    
    res.json({ success: true, alert });
});

// API: Remove resolved alerts to clean up (optional helper)
app.post('/api/alerts/cleanup', (req, res) => {
    activeAlerts = activeAlerts.filter(a => a.status !== "Resolved");
    res.json({ success: true, count: activeAlerts.length });
});

// Start Server with Graceful Port Fallback
const startServer = (portToTry) => {
    const server = app.listen(portToTry, '0.0.0.0', () => {
        console.log(`===================================================`);
        console.log(`GuardianSOS Service running on: http://localhost:${portToTry}`);
        console.log(`Dispatcher console at: http://localhost:${portToTry}/dispatcher.html`);
        console.log(`===================================================`);
    });

    server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
            console.log(`Port ${portToTry} in use, trying port ${portToTry + 1}...`);
            setTimeout(() => startServer(portToTry + 1), 500);
        } else {
            console.error('Server error:', err);
        }
    });
};

startServer(PORT);
