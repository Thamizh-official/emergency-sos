// GUARDIANSOS - APPLICATION ENGINE

document.addEventListener('DOMContentLoaded', () => {
    // STATE MANAGERS
    let appState = {
        contacts: [],
        medicalId: {
            name: '',
            blood: 'Unknown',
            allergies: '',
            conditions: '',
            medications: '',
            notes: ''
        },
        location: {
            lat: null,
            lng: null,
            acc: null,
            watchId: null,
            address: ''
        },
        activeTab: 'dashboard',
        sosCountdownTimer: null,
        sosCountdownVal: 3,
        sosIsActive: false,
        sirenIsPlaying: false,
        map: null,
        mapMarker: null,
        mapAccuracyCircle: null,
        
        // AI State Additions
        geminiApiKey: '',
        aiChatHistory: [],
        voiceTriggerActive: false,
        voiceRecognition: null,
        isRecordingAmbient: false,
        ambientRecorder: null,
        ambientAudioChunks: [],
        speechSynthesizer: window.speechSynthesis,
        activeSpeechUtterance: null,
        isSpeaking: false,
        latestAiDiagnostic: null,
        serverAlertId: null,
        
        // Calming Guide State
        breathingState: {
            active: false,
            phase: 0, // 0: Inhale, 1: Hold (Full), 2: Exhale, 3: Hold (Empty)
            timerVal: 4,
            intervalId: null,
            audioCtx: null,
            osc: null,
            gainNode: null,
            soundEnabled: true
        }
    };

    // AUDIO SYNTHESIZER FOR EMERGENCY ALARM
    let audioCtx = null;
    let sirenOsc = null;
    let sirenLfo = null;
    let sirenGain = null;

    // API URL RESOLVER (Supports Web, Capacitor Native Mobile App, and custom remote servers)
    function getApiUrl(endpoint) {
        const customUrl = localStorage.getItem('guardiansos_server_url');
        if (customUrl) return customUrl.replace(/\/$/, '') + endpoint;
        const isCapacitor = window.Capacitor !== undefined || window.location.protocol.startsWith('capacitor') || window.location.protocol === 'file:';
        if (isCapacitor) {
            return 'http://10.157.174.139:3005' + endpoint;
        }
        return endpoint;
    }

    function initAudio() {
        if (!audioCtx) {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        }
    }

    function startSiren() {
        if (appState.sirenIsPlaying) return;
        initAudio();
        
        if (audioCtx.state === 'suspended') {
            audioCtx.resume();
        }

        // Create Nodes
        sirenOsc = audioCtx.createOscillator();
        sirenLfo = audioCtx.createOscillator();
        let lfoGain = audioCtx.createGain();
        sirenGain = audioCtx.createGain();

        // Configure Main Oscillator
        sirenOsc.type = 'triangle'; // Warmer but piercing wail
        sirenOsc.frequency.setValueAtTime(800, audioCtx.currentTime); // Base frequency

        // Configure LFO (Modulates frequency of main oscillator for wailing sound)
        sirenLfo.frequency.setValueAtTime(2.0, audioCtx.currentTime); // Wail cycle: 2 Hz (2 wails per sec)
        lfoGain.gain.setValueAtTime(250, audioCtx.currentTime); // Modulate pitch between 550Hz and 1050Hz

        // Configure Gain (Volume control)
        sirenGain.gain.setValueAtTime(0.5, audioCtx.currentTime);

        // Connections
        sirenLfo.connect(lfoGain);
        lfoGain.connect(sirenOsc.frequency);
        
        sirenOsc.connect(sirenGain);
        sirenGain.connect(audioCtx.destination);

        // Start Oscillators
        sirenLfo.start();
        sirenOsc.start();

        appState.sirenIsPlaying = true;
        updateSirenUI();
    }

    function stopSiren() {
        if (!appState.sirenIsPlaying) return;
        try {
            if (sirenOsc) {
                sirenOsc.stop();
                sirenOsc.disconnect();
            }
            if (sirenLfo) {
                sirenLfo.stop();
                sirenLfo.disconnect();
            }
        } catch (e) {
            console.error("Error stopping siren oscillators:", e);
        }
        appState.sirenIsPlaying = false;
        updateSirenUI();
    }

    function toggleSiren() {
        if (appState.sirenIsPlaying) {
            stopSiren();
        } else {
            startSiren();
        }
    }

    function updateSirenUI() {
        const testSirenBtn = document.getElementById('test-siren-btn');
        const muteBtn = document.getElementById('mute-siren-btn');
        const alertIndicator = document.getElementById('alert-siren-indicator');

        if (appState.sirenIsPlaying) {
            testSirenBtn.innerHTML = '<i class="fa-solid fa-square"></i> Stop Alarm';
            testSirenBtn.classList.add('danger-btn');
            
            muteBtn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i> Mute Siren Alarm';
            muteBtn.classList.add('active');
            
            if (alertIndicator) alertIndicator.classList.remove('hidden');
        } else {
            testSirenBtn.innerHTML = '<i class="fa-solid fa-play"></i> Test Alarm';
            testSirenBtn.classList.remove('danger-btn');
            
            muteBtn.innerHTML = '<i class="fa-solid fa-volume-high"></i> Sound Siren Alarm';
            muteBtn.classList.remove('active');
            
            if (alertIndicator) alertIndicator.classList.add('hidden');
        }
    }

    // DOM ELEMENTS
    const navItems = document.querySelectorAll('.nav-item');
    const tabs = document.querySelectorAll('.tab-content');
    const contactsList = document.getElementById('contacts-list');
    const openContactModalBtn = document.getElementById('open-contact-modal-btn');
    const closeContactModalBtn = document.getElementById('close-contact-modal-btn');
    const contactModal = document.getElementById('contact-modal');
    const contactForm = document.getElementById('contact-form');
    const deleteContactBtn = document.getElementById('delete-contact-btn');
    const testSirenBtn = document.getElementById('test-siren-btn');
    
    // Medical ID Elements
    const medicalIdDisplay = document.getElementById('medical-id-display');
    const medicalIdForm = document.getElementById('medical-id-form');
    const editMedicalBtn = document.getElementById('edit-medical-btn');
    const cancelMedicalBtn = document.getElementById('cancel-medical-btn');
    const connectionStatusBadge = document.getElementById('connection-status');
    const gpsStatusTxt = document.getElementById('gps-status-txt');
    const contactsCountTxt = document.getElementById('contacts-count-txt');

    // SOS UI Overlay Elements
    const sosBtn = document.getElementById('sos-btn');
    const sosOverlay = document.getElementById('sos-overlay');
    const countdownView = document.getElementById('sos-countdown-view');
    const activeAlertView = document.getElementById('sos-active-view');
    const countdownNum = document.getElementById('countdown-number');
    const cancelSosBtn = document.getElementById('cancel-sos-btn');
    const muteSirenBtn = document.getElementById('mute-siren-btn');
    const terminateSosBtn = document.getElementById('terminate-sos-btn');
    const alertCoordsVal = document.getElementById('alert-coords-val');

    // Broadcast Elements
    const shareNativeBtn = document.getElementById('share-native-btn');
    const shareWhatsappBtn = document.getElementById('share-whatsapp-btn');
    const shareSmsBtn = document.getElementById('share-sms-btn');
    const copySosLinkBtn = document.getElementById('copy-sos-link-btn');

    // Recenter & Copy Coords Elements
    const recenterMapBtn = document.getElementById('recenter-map-btn');
    const copyCoordsBtn = document.getElementById('copy-coords-btn');

    // AI Guard DOM Elements
    const aiSettingsToggle = document.getElementById('ai-settings-toggle');
    const aiSettingsBody = document.getElementById('ai-settings-body');
    const geminiKeyInput = document.getElementById('gemini-key-input');
    const saveKeyBtn = document.getElementById('save-key-btn');
    const apiStatusIndicator = document.getElementById('api-status-indicator');
    
    const aiChatLog = document.getElementById('ai-chat-log');
    const typingIndicator = document.getElementById('typing-indicator');
    const aiChatInput = document.getElementById('ai-chat-input');
    const aiSendMsgBtn = document.getElementById('ai-send-msg-btn');
    const aiMicInputBtn = document.getElementById('ai-mic-input-btn');
    const suggestionChips = document.querySelectorAll('.suggest-chip');
    
    const aiUploadImgBtn = document.getElementById('ai-upload-img-btn');
    const aiVisionFile = document.getElementById('ai-vision-file');
    const aiRecordAudioBtn = document.getElementById('ai-record-audio-btn');
    const openPanicBreathingBtn = document.getElementById('open-panic-breathing-btn');
    const voiceTriggerToggle = document.getElementById('voice-trigger-toggle');

    // Calming Breathing Modal Elements
    const panicBreathingModal = document.getElementById('panic-breathing-modal');
    const closeBreathingBtn = document.getElementById('close-breathing-btn');
    const breathingCircle = document.getElementById('breathing-circle');
    const breathingTimerNum = document.getElementById('breathing-timer-num');
    const breathingInstruction = document.getElementById('breathing-instruction');
    const breathingMusicBtn = document.getElementById('breathing-music-btn');

    // INITIALIZATION FUNCTION
    function init() {
        loadLocalStorage();
        setupNavigation();
        setupContacts();
        setupMedicalId();
        startLocationTracking();
        setupOnlineOfflineListeners();
        setupSOSEvents();
        setupKeyboardShortcuts();
        
        // AI & Calming Initializations
        setupAIEvents();
        setupBreathingEvents();
        syncWithBackendKeyStatus();
        initVoiceTriggerIfNeeded();

        // Phase 2 Initializations
        setupPhase2Events();

        // PWA & Lock Screen Shortcut Initializations
        setupPWAAndLockScreen();

        // Onboarding & Project Review Wizard Initializations
        setupOnboardingWizard();

        // Lock Screen Access Simulator Initializations
        setupLockScreenSimulator();
    }

    // LOCK SCREEN ACCESS SIMULATOR DEMO
    function setupLockScreenSimulator() {
        const lockscreenSimModal = document.getElementById('lockscreen-simulator-modal');
        const lockscreenDemoBtn = document.getElementById('lockscreen-demo-btn');
        const closeLockscreenSimBtn = document.getElementById('close-lockscreen-sim-btn');
        const simSosShortcutBtn = document.getElementById('sim-sos-shortcut-btn');
        const simClockTime = document.getElementById('sim-clock-time');
        const simClockDate = document.getElementById('sim-clock-date');

        let clockInterval = null;

        const updateClock = () => {
            const now = new Date();
            const hours = String(now.getHours()).padStart(2, '0');
            const minutes = String(now.getMinutes()).padStart(2, '0');
            if (simClockTime) simClockTime.textContent = `${hours}:${minutes}`;

            const options = { weekday: 'long', month: 'long', day: 'numeric' };
            if (simClockDate) simClockDate.textContent = now.toLocaleDateString('en-US', options);
        };

        const openSimulator = () => {
            updateClock();
            clockInterval = setInterval(updateClock, 1000);
            if (lockscreenSimModal) lockscreenSimModal.classList.remove('hidden');
        };

        const closeSimulator = () => {
            if (clockInterval) clearInterval(clockInterval);
            if (lockscreenSimModal) lockscreenSimModal.classList.add('hidden');
        };

        if (lockscreenDemoBtn) lockscreenDemoBtn.addEventListener('click', openSimulator);
        if (closeLockscreenSimBtn) closeLockscreenSimBtn.addEventListener('click', closeSimulator);

        if (simSosShortcutBtn) {
            simSosShortcutBtn.addEventListener('click', () => {
                // Unlock Animation effect
                simSosShortcutBtn.style.transform = 'scale(1.4)';
                setTimeout(() => {
                    simSosShortcutBtn.style.transform = '';
                    closeSimulator();
                    
                    // Trigger SOS quick action sequence
                    if (!appState.sosIsActive) {
                        triggerSOSAlertSequence(true); // Skip countdown
                        showToast('🔓 Lock Screen Access Triggered! SOS Alert Broadcasted!');
                    }
                }, 350);
            });
        }
    }

    // ONBOARDING & PROJECT REVIEW WIZARD
    function setupOnboardingWizard() {
        const onboardingModal = document.getElementById('onboarding-modal');
        const reviewModeBtn = document.getElementById('review-mode-btn');
        const closeOnboardingBtn = document.getElementById('close-onboarding-btn');
        const obPrevBtn = document.getElementById('ob-prev-btn');
        const obNextBtn = document.getElementById('ob-next-btn');
        const obFinishBtn = document.getElementById('ob-finish-btn');
        const grantGpsBtn = document.getElementById('onboarding-grant-gps-btn');

        let currentStep = 1;
        const totalSteps = 5;

        const updateWizardStepUI = () => {
            // Update step cards visibility
            for (let i = 1; i <= totalSteps; i++) {
                const card = document.getElementById(`onboarding-step-${i}`);
                if (card) {
                    if (i === currentStep) {
                        card.classList.remove('hidden');
                        card.classList.add('active');
                    } else {
                        card.classList.remove('active');
                        card.classList.add('hidden');
                    }
                }
            }

            // Update stepper progress bar bubbles
            document.querySelectorAll('.stepper-step').forEach(stepEl => {
                const stepNum = parseInt(stepEl.getAttribute('data-step'));
                stepEl.classList.remove('active', 'completed');
                if (stepNum === currentStep) {
                    stepEl.classList.add('active');
                } else if (stepNum < currentStep) {
                    stepEl.classList.add('completed');
                }
            });

            // Button state toggles
            if (currentStep === 1) {
                if (obPrevBtn) obPrevBtn.classList.add('hidden');
            } else {
                if (obPrevBtn) obPrevBtn.classList.remove('hidden');
            }

            if (currentStep === totalSteps) {
                if (obNextBtn) obNextBtn.classList.add('hidden');
                if (obFinishBtn) obFinishBtn.classList.remove('hidden');
            } else {
                if (obNextBtn) obNextBtn.classList.remove('hidden');
                if (obFinishBtn) obFinishBtn.classList.add('hidden');
            }
        };

        const saveWizardData = () => {
            // Save Step 2 contact input if populated
            const name = document.getElementById('ob-contact-name')?.value.trim();
            const phone = document.getElementById('ob-contact-phone')?.value.trim();
            const relation = document.getElementById('ob-contact-relation')?.value.trim();

            if (name && phone) {
                const existingIdx = appState.contacts.findIndex(c => c.phone === phone);
                if (existingIdx === -1) {
                    appState.contacts.push({ name, phone, relation: relation || 'Guardian' });
                    localStorage.setItem('guardian_contacts', JSON.stringify(appState.contacts));
                    renderContacts();
                    updateContactsCountUI();
                }
            }

            // Save Step 3 medical input if populated
            const medName = document.getElementById('ob-med-name')?.value.trim();
            const medBlood = document.getElementById('ob-med-blood')?.value;
            const medAllergies = document.getElementById('ob-med-allergies')?.value.trim();

            if (medName) {
                appState.medicalId.name = medName;
                if (medBlood) appState.medicalId.blood = medBlood;
                if (medAllergies) appState.medicalId.allergies = medAllergies;
                localStorage.setItem('guardian_medical', JSON.stringify(appState.medicalId));
                updateMedicalIdDisplayUI();
            }
        };

        const openWizard = (step = 1) => {
            currentStep = step;
            updateWizardStepUI();
            if (onboardingModal) onboardingModal.classList.remove('hidden');
        };

        const closeWizard = () => {
            if (onboardingModal) onboardingModal.classList.add('hidden');
        };

        if (reviewModeBtn) reviewModeBtn.addEventListener('click', () => openWizard(1));
        if (closeOnboardingBtn) closeOnboardingBtn.addEventListener('click', closeWizard);

        if (obNextBtn) {
            obNextBtn.addEventListener('click', () => {
                saveWizardData();
                if (currentStep < totalSteps) {
                    currentStep++;
                    updateWizardStepUI();
                }
            });
        }

        if (obPrevBtn) {
            obPrevBtn.addEventListener('click', () => {
                if (currentStep > 1) {
                    currentStep--;
                    updateWizardStepUI();
                }
            });
        }

        if (obFinishBtn) {
            obFinishBtn.addEventListener('click', () => {
                saveWizardData();
                localStorage.setItem('guardian_onboarded', 'true');
                closeWizard();
                showToast('Setup Complete! GuardianSOS Personal Shield Active');
            });
        }

        if (grantGpsBtn) {
            grantGpsBtn.addEventListener('click', () => {
                if (navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                        (pos) => {
                            showToast('GPS Signal Synced & Permission Verified!');
                            grantGpsBtn.innerHTML = '<i class="fa-solid fa-check"></i> GPS Granted';
                            grantGpsBtn.className = 'primary-btn sm-btn success-btn';
                        },
                        (err) => {
                            showToast('GPS Permission requested. Please allow location access.');
                        }
                    );
                }
            });
        }

        // Auto open on first visit
        const isOnboarded = localStorage.getItem('guardian_onboarded');
        if (!isOnboarded) {
            setTimeout(() => openWizard(1), 800);
        }
    }

    // PWA SERVICE WORKER & LOCK SCREEN SHORTCUT HANDLERS
    function setupPWAAndLockScreen() {
        // 1. Service Worker Registration
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('./sw.js')
                    .then(reg => console.log('[PWA] ServiceWorker registered with scope:', reg.scope))
                    .catch(err => console.warn('[PWA] ServiceWorker registration failed:', err));
            });
        }

        // 2. PWA Install Prompt Listener
        let deferredPrompt = null;
        const pwaInstallBtn = document.getElementById('pwa-install-btn');
        const modalInstallPwaBtn = document.getElementById('modal-install-pwa-btn');

        window.addEventListener('beforeinstallprompt', (e) => {
            e.preventDefault();
            deferredPrompt = e;
            if (pwaInstallBtn) pwaInstallBtn.classList.remove('hidden');
            if (modalInstallPwaBtn) {
                modalInstallPwaBtn.innerHTML = '<i class="fa-solid fa-download"></i> Install App Now';
            }
        });

        const triggerPwaInstall = async () => {
            if (!deferredPrompt) {
                showToast('App is already installed or open in browser.');
                return;
            }
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            console.log('[PWA] User choice outcome:', outcome);
            deferredPrompt = null;
            if (pwaInstallBtn) pwaInstallBtn.classList.add('hidden');
        };

        if (pwaInstallBtn) pwaInstallBtn.addEventListener('click', triggerPwaInstall);
        if (modalInstallPwaBtn) modalInstallPwaBtn.addEventListener('click', triggerPwaInstall);

        window.addEventListener('appinstalled', () => {
            console.log('[PWA] GuardianSOS installed successfully');
            if (pwaInstallBtn) pwaInstallBtn.classList.add('hidden');
            showToast('GuardianSOS App Installed successfully!');
        });

        // 3. Lock Screen Guide Modal Handlers
        const lockscreenModal = document.getElementById('lockscreen-modal');
        const lockscreenGuideBtn = document.getElementById('lockscreen-guide-btn');
        const closeLockscreenModalBtn = document.getElementById('close-lockscreen-modal-btn');
        const openLockscreenBanner = document.getElementById('open-lockscreen-modal-banner');

        const openLockscreenGuideModal = () => {
            if (lockscreenModal) lockscreenModal.classList.remove('hidden');
        };

        const closeLockscreenGuideModal = () => {
            if (lockscreenModal) lockscreenModal.classList.add('hidden');
        };

        if (lockscreenGuideBtn) lockscreenGuideBtn.addEventListener('click', openLockscreenGuideModal);
        if (openLockscreenBanner) openLockscreenBanner.addEventListener('click', openLockscreenGuideModal);
        if (closeLockscreenModalBtn) closeLockscreenModalBtn.addEventListener('click', closeLockscreenGuideModal);

        if (lockscreenModal) {
            lockscreenModal.addEventListener('click', (e) => {
                if (e.target === lockscreenModal) closeLockscreenGuideModal();
            });
        }

        // Device selection tabs inside modal
        const deviceTabBtns = document.querySelectorAll('.device-tab-btn');
        const deviceGuidePanels = document.querySelectorAll('.device-guide-panel');

        deviceTabBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const targetId = btn.getAttribute('data-target');
                deviceTabBtns.forEach(b => b.classList.remove('active'));
                deviceGuidePanels.forEach(p => {
                    p.classList.remove('active');
                    p.classList.add('hidden');
                });

                btn.classList.add('active');
                const targetPanel = document.getElementById(targetId);
                if (targetPanel) {
                    targetPanel.classList.remove('hidden');
                    targetPanel.classList.add('active');
                }
            });
        });

        // 4. Auto-Trigger SOS if launched via Manifest Shortcut (?action=sos or ?trigger_sos=1)
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('action') === 'sos' || urlParams.get('trigger_sos') === '1') {
            console.log('[Shortcut] SOS Quick Action launched from Lock Screen!');
            setTimeout(() => {
                if (!appState.sosIsActive) {
                    triggerSOSAlertSequence(true); // Skip countdown for quick launch
                    showToast('Quick Access: SOS Activated from Lock Screen!');
                }
            }, 500);
        }

        // 5. Lock Screen Emergency Shield Persistent Notification
        const lockscreenBannerToggle = document.getElementById('lockscreen-banner-toggle');
        const lockscreenBannerStatusTxt = document.getElementById('lockscreen-banner-status-txt');

        function sendBannerMessage(isSos = false) {
            if (!('serviceWorker' in navigator)) return;
            const msg = {
                type: 'SHOW_LOCKSCREEN_BANNER',
                isSosActive: isSos
            };
            if (navigator.serviceWorker.controller) {
                navigator.serviceWorker.controller.postMessage(msg);
            } else if (navigator.serviceWorker.ready) {
                navigator.serviceWorker.ready.then(reg => {
                    if (reg.active) reg.active.postMessage(msg);
                });
            }
        }

        function hideBannerMessage() {
            if (!('serviceWorker' in navigator)) return;
            const msg = { type: 'HIDE_LOCKSCREEN_BANNER' };
            if (navigator.serviceWorker.controller) {
                navigator.serviceWorker.controller.postMessage(msg);
            } else if (navigator.serviceWorker.ready) {
                navigator.serviceWorker.ready.then(reg => {
                    if (reg.active) reg.active.postMessage(msg);
                });
            }
        }

        window.updateGuardianLockscreenBanner = sendBannerMessage;

        async function enableLockscreenBanner() {
            if (!('Notification' in window)) {
                if (lockscreenBannerStatusTxt) lockscreenBannerStatusTxt.textContent = "Notifications not supported on this browser";
                return;
            }

            if (Notification.permission === 'default') {
                const perm = await Notification.requestPermission();
                if (perm !== 'granted') {
                    if (lockscreenBannerToggle) lockscreenBannerToggle.checked = false;
                    if (lockscreenBannerStatusTxt) lockscreenBannerStatusTxt.textContent = "Permission denied. Allow notifications in Settings.";
                    return;
                }
            } else if (Notification.permission === 'denied') {
                if (lockscreenBannerToggle) lockscreenBannerToggle.checked = false;
                if (lockscreenBannerStatusTxt) lockscreenBannerStatusTxt.textContent = "Notifications blocked. Enable in Chrome/App Settings.";
                return;
            }

            localStorage.setItem('guardiansos_lockscreen_banner', 'enabled');
            sendBannerMessage(appState.sosIsActive);
            if (lockscreenBannerStatusTxt) lockscreenBannerStatusTxt.textContent = "Active — Visible on Lock Screen & Notification Shade";
        }

        function disableLockscreenBanner() {
            localStorage.setItem('guardiansos_lockscreen_banner', 'disabled');
            hideBannerMessage();
            if (lockscreenBannerStatusTxt) lockscreenBannerStatusTxt.textContent = "Disabled — Toggle to activate on Lock Screen";
            showToast("Lock Screen Emergency Shield Disabled.");
        }

        if (lockscreenBannerToggle) {
            const savedSetting = localStorage.getItem('guardiansos_lockscreen_banner');
            const shouldEnable = savedSetting !== 'disabled'; // Default enabled
            lockscreenBannerToggle.checked = shouldEnable;

            lockscreenBannerToggle.addEventListener('change', (e) => {
                if (e.target.checked) {
                    enableLockscreenBanner();
                } else {
                    disableLockscreenBanner();
                }
            });

            // Initial auto-activation after page load and SW is active
            if (shouldEnable && 'serviceWorker' in navigator) {
                navigator.serviceWorker.ready.then(() => {
                    setTimeout(() => {
                        enableLockscreenBanner();
                    }, 1000);
                });
            }
        }

        // Listen for messages from Service Worker (when user taps [ 🆘 TRIGGER SOS ] on lock screen notification)
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.addEventListener('message', (event) => {
                if (!event.data) return;
                if (event.data.type === 'NOTIFICATION_TRIGGER_SOS') {
                    console.log('[LockScreen Notification] Trigger SOS received from lock screen click!');
                    if (!appState.sosIsActive) {
                        triggerSOSAlertSequence(true);
                    }
                }
            });
        }
    }

    // LOAD LOCAL STORAGE DATA
    function loadLocalStorage() {
        // Contacts load
        const storedContacts = localStorage.getItem('guardian_contacts');
        if (storedContacts) {
            appState.contacts = JSON.parse(storedContacts);
        } else {
            appState.contacts = [];
        }

        // Medical ID load
        const storedMedical = localStorage.getItem('guardian_medical');
        if (storedMedical) {
            appState.medicalId = JSON.parse(storedMedical);
        } else {
            appState.medicalId = {
                name: 'Emergency User',
                blood: 'Unknown',
                allergies: 'None declared',
                conditions: 'None declared',
                medications: 'None declared',
                notes: 'Please contact my emergency list immediately.'
            };
            localStorage.setItem('guardian_medical', JSON.stringify(appState.medicalId));
        }

        // Gemini Key load
        const storedKey = localStorage.getItem('gemini_api_key');
        if (storedKey) {
            appState.geminiApiKey = storedKey;
            geminiKeyInput.value = storedKey;
        }

        // Voice trigger toggle state
        const storedVoiceTrigger = localStorage.getItem('voice_trigger_active');
        if (storedVoiceTrigger) {
            appState.voiceTriggerActive = JSON.parse(storedVoiceTrigger);
            voiceTriggerToggle.checked = appState.voiceTriggerActive;
        }

        updateContactsCountUI();
    }

    // TABS SYSTEM NAVIGATION
    function setupNavigation() {
        navItems.forEach(item => {
            item.addEventListener('click', () => {
                const tabTarget = item.getAttribute('data-tab');
                switchTab(tabTarget);
            });
        });

        document.body.addEventListener('click', (e) => {
            if (e.target.classList.contains('trigger-add-contact-btn')) {
                openContactModal();
            }
        });

        const contactsCountCard = document.getElementById('card-contacts-count');
        if (contactsCountCard) {
            contactsCountCard.addEventListener('click', () => switchTab('contacts'));
        }

        const gpsCard = document.getElementById('card-gps');
        if (gpsCard) {
            gpsCard.addEventListener('click', () => switchTab('map'));
        }
    }

    function switchTab(tabId) {
        // Prevent navigation only when the full-screen SOS overlay is active
        if (appState.sosIsActive && !sosOverlay.classList.contains('hidden')) return;
        
        navItems.forEach(item => {
            if (item.getAttribute('data-tab') === tabId) {
                item.classList.add('active');
            } else {
                item.classList.remove('active');
            }
        });

        tabs.forEach(tab => {
            const currentTabId = tab.getAttribute('id').replace('tab-', '');
            if (currentTabId === tabId) {
                tab.classList.add('active');
            } else {
                tab.classList.remove('active');
            }
        });

        appState.activeTab = tabId;

        // Leaflet maps redraw fix when shown
        if (tabId === 'map') {
            initOrRefreshMap();
        }
    }

    // ONLINE / OFFLINE DETECTOR
    function setupOnlineOfflineListeners() {
        function updateOnlineStatus() {
            if (navigator.onLine) {
                connectionStatusBadge.className = 'status-badge status-ready';
                connectionStatusBadge.querySelector('.status-text').textContent = 'System Active';
            } else {
                connectionStatusBadge.className = 'status-badge status-warning';
                connectionStatusBadge.querySelector('.status-text').textContent = 'Offline Mode';
            }
        }

        window.addEventListener('online', updateOnlineStatus);
        window.addEventListener('offline', updateOnlineStatus);
        updateOnlineStatus(); // initial run
    }

    // CONTACTS CODEBLOCK
    function setupContacts() {
        renderContacts();

        openContactModalBtn.addEventListener('click', () => openContactModal());
        closeContactModalBtn.addEventListener('click', closeContactModal);
        
        contactForm.addEventListener('submit', (e) => {
            e.preventDefault();
            saveContact();
        });

        deleteContactBtn.addEventListener('click', deleteContact);
    }

    function renderContacts() {
        if (appState.contacts.length === 0) {
            contactsList.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-user-shield empty-icon"></i>
                    <p>No emergency contacts added yet</p>
                    <button class="primary-btn trigger-add-contact-btn">Add Contact Now</button>
                </div>
            `;
            return;
        }

        contactsList.innerHTML = '';
        appState.contacts.forEach((contact, index) => {
            const card = document.createElement('div');
            card.className = 'contact-item-card';
            card.innerHTML = `
                <div class="contact-info-block">
                    <div class="contact-avatar">
                        <i class="fa-solid fa-user"></i>
                    </div>
                    <div class="contact-details-text">
                        <h4>${escapeHTML(contact.name)} <span class="relationship-badge">${escapeHTML(contact.relation)}</span></h4>
                        <p>${escapeHTML(contact.phone)}</p>
                    </div>
                </div>
                <div class="contact-card-actions">
                    <a href="tel:${contact.phone}" class="action-icon-btn call-contact-btn" title="Call Contact">
                        <i class="fa-solid fa-phone"></i>
                    </a>
                    <button class="action-icon-btn edit-contact-btn" data-index="${index}" title="Edit Contact">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                </div>
            `;
            contactsList.appendChild(card);
        });

        // Edit contact listeners
        document.querySelectorAll('.edit-contact-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = e.currentTarget.getAttribute('data-index');
                openContactModal(parseInt(index));
            });
        });

        // Outgoing call simulation trigger
        document.querySelectorAll('.call-contact-btn').forEach((btn, idx) => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const contact = appState.contacts[idx];
                startOutgoingCallSimulation(contact.name, contact.phone);
            });
        });
    }

    function openContactModal(index = null) {
        contactForm.reset();
        deleteContactBtn.classList.add('hidden');
        document.getElementById('contact-index').value = '';
        
        if (index !== null) {
            document.getElementById('contact-modal-title').textContent = 'Edit Emergency Contact';
            const contact = appState.contacts[index];
            document.getElementById('contact-name').value = contact.name;
            document.getElementById('contact-phone').value = contact.phone;
            document.getElementById('contact-relation').value = contact.relation;
            document.getElementById('contact-index').value = index;
            deleteContactBtn.classList.remove('hidden');
        } else {
            document.getElementById('contact-modal-title').textContent = 'Add Emergency Contact';
        }
        
        contactModal.classList.remove('hidden');
    }

    function closeContactModal() {
        contactModal.classList.add('hidden');
    }

    function saveContact() {
        const name = document.getElementById('contact-name').value.trim();
        const phone = document.getElementById('contact-phone').value.trim();
        const relation = document.getElementById('contact-relation').value.trim();
        const indexVal = document.getElementById('contact-index').value;

        const contactData = { name, phone, relation };

        if (indexVal !== '') {
            appState.contacts[parseInt(indexVal)] = contactData;
        } else {
            appState.contacts.push(contactData);
        }

        localStorage.setItem('guardian_contacts', JSON.stringify(appState.contacts));
        renderContacts();
        updateContactsCountUI();
        closeContactModal();
    }

    function deleteContact() {
        const indexVal = document.getElementById('contact-index').value;
        if (indexVal !== '') {
            appState.contacts.splice(parseInt(indexVal), 1);
            localStorage.setItem('guardian_contacts', JSON.stringify(appState.contacts));
            renderContacts();
            updateContactsCountUI();
            closeContactModal();
        }
    }

    function updateContactsCountUI() {
        const count = appState.contacts.length;
        contactsCountTxt.textContent = `${count} Contact${count !== 1 ? 's' : ''} Configured`;
    }

    // MEDICAL ID SECTION
    function setupMedicalId() {
        updateMedicalIdDisplayUI();

        editMedicalBtn.addEventListener('click', () => {
            medicalIdDisplay.classList.add('hidden');
            medicalIdForm.classList.remove('hidden');

            document.getElementById('med-name').value = appState.medicalId.name;
            document.getElementById('med-blood').value = appState.medicalId.blood;
            document.getElementById('med-allergies').value = appState.medicalId.allergies;
            document.getElementById('med-conditions').value = appState.medicalId.conditions;
            document.getElementById('med-medications').value = appState.medicalId.medications;
            document.getElementById('med-notes').value = appState.medicalId.notes;
        });

        cancelMedicalBtn.addEventListener('click', () => {
            medicalIdForm.classList.add('hidden');
            medicalIdDisplay.classList.remove('hidden');
        });

        medicalIdForm.addEventListener('submit', (e) => {
            e.preventDefault();
            
            appState.medicalId = {
                name: document.getElementById('med-name').value.trim(),
                blood: document.getElementById('med-blood').value,
                allergies: document.getElementById('med-allergies').value.trim() || 'None declared',
                conditions: document.getElementById('med-conditions').value.trim() || 'None declared',
                medications: document.getElementById('med-medications').value.trim() || 'None declared',
                notes: document.getElementById('med-notes').value.trim() || 'No extra notes'
            };

            localStorage.setItem('guardian_medical', JSON.stringify(appState.medicalId));
            updateMedicalIdDisplayUI();
            
            medicalIdForm.classList.add('hidden');
            medicalIdDisplay.classList.remove('hidden');
        });
    }

    function updateMedicalIdDisplayUI() {
        document.getElementById('display-med-name').textContent = appState.medicalId.name || 'User Name';
        document.getElementById('display-med-blood').textContent = `Blood Type: ${appState.medicalId.blood}`;
        document.getElementById('display-med-allergies').textContent = appState.medicalId.allergies;
        document.getElementById('display-med-conditions').textContent = appState.medicalId.conditions;
        document.getElementById('display-med-medications').textContent = appState.medicalId.medications;
        document.getElementById('display-med-notes').textContent = appState.medicalId.notes;
    }

    // GEOLOCATION & HIGH-PRECISION MAPPING SYSTEM
    let lastGeocodeTime = 0;
    function triggerReverseGeocode(lat, lng) {
        const now = Date.now();
        if (now - lastGeocodeTime < 15000 && appState.location.address) return;
        lastGeocodeTime = now;

        fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`, {
            headers: { 'Accept-Language': 'en' }
        })
        .then(res => res.json())
        .then(data => {
            if (data && data.display_name) {
                const parts = data.display_name.split(',').slice(0, 3).map(p => p.trim());
                appState.location.address = parts.join(', ');
                const addrEl = document.getElementById('gps-address-txt');
                if (addrEl) addrEl.textContent = appState.location.address;
            }
        })
        .catch(err => {
            console.warn("[GPS] Geocoding skipped/offline:", err);
        });
    }

    function handlePositionUpdate(position) {
        const { latitude, longitude, accuracy } = position.coords;
        const roundedAcc = Math.round(accuracy);

        appState.location.lat = latitude;
        appState.location.lng = longitude;
        appState.location.acc = roundedAcc;

        // Dynamic GPS status badge based on meter accuracy
        if (roundedAcc <= 15) {
            gpsStatusTxt.innerHTML = `<span style="color: #4ade80;"><i class="fa-solid fa-satellite"></i> High Precision (±${roundedAcc}m)</span>`;
        } else if (roundedAcc <= 40) {
            gpsStatusTxt.innerHTML = `<span style="color: #38bdf8;"><i class="fa-solid fa-satellite"></i> Accurate (±${roundedAcc}m)</span>`;
        } else if (roundedAcc <= 100) {
            gpsStatusTxt.innerHTML = `<span style="color: #facc15;"><i class="fa-solid fa-satellite-dish"></i> Good Signal (±${roundedAcc}m)</span>`;
        } else {
            gpsStatusTxt.innerHTML = `<span style="color: #fb923c;"><i class="fa-solid fa-tower-cell"></i> Network Fix (±${roundedAcc}m)</span>`;
        }

        const latEl = document.getElementById('coord-lat');
        const lngEl = document.getElementById('coord-lng');
        const accEl = document.getElementById('coord-acc');
        if (latEl) latEl.textContent = latitude.toFixed(6);
        if (lngEl) lngEl.textContent = longitude.toFixed(6);
        if (accEl) accEl.textContent = `${roundedAcc} m`;

        if (appState.sosIsActive) {
            alertCoordsVal.textContent = `${latitude.toFixed(6)}, ${longitude.toFixed(6)} (±${roundedAcc}m)`;
            broadcastAlertState();
        }

        if (appState.activeTab === 'map' && appState.map) {
            updateMapMarker();
        }

        triggerReverseGeocode(latitude, longitude);
    }

    function forceAccurateGPSLock() {
        if (!navigator.geolocation) return;
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                console.log("[GPS] Forced High-Accuracy Lock achieved:", pos.coords.accuracy);
                handlePositionUpdate(pos);
            },
            (err) => {
                console.warn("[GPS] Fresh high-accuracy lock attempt:", err.message);
            },
            {
                enableHighAccuracy: true,
                timeout: 12000,
                maximumAge: 0
            }
        );
    }

    function startLocationTracking() {
        if (!navigator.geolocation) {
            gpsStatusTxt.textContent = 'Not supported';
            connectionStatusBadge.className = 'status-badge status-error';
            connectionStatusBadge.querySelector('.status-text').textContent = 'GPS Unavailable';
            return;
        }

        gpsStatusTxt.innerHTML = '<span style="color: #94a3b8;"><i class="fa-solid fa-spinner fa-spin"></i> Locking GPS Satellites...</span>';

        // Trigger immediate high-precision position query
        forceAccurateGPSLock();

        // Continuous high-precision hardware watch
        appState.location.watchId = navigator.geolocation.watchPosition(
            (position) => {
                handlePositionUpdate(position);
            },
            (error) => {
                console.error("GPS Watch Position Error: ", error);
                if (appState.location.lat === null) {
                    gpsStatusTxt.innerHTML = '<span style="color: #ef4444;"><i class="fa-solid fa-triangle-exclamation"></i> GPS Signal Searching...</span>';
                }
                if (appState.sosIsActive) {
                    alertCoordsVal.textContent = 'Signal Searching (Timeout)';
                }
            },
            {
                enableHighAccuracy: true,
                timeout: 15000,
                maximumAge: 0
            }
        );

        recenterMapBtn.addEventListener('click', recenterMap);
        copyCoordsBtn.addEventListener('click', copyCoordinatesToClipboard);
    }

    function initOrRefreshMap() {
        if (appState.map) {
            setTimeout(() => {
                appState.map.invalidateSize();
                updateMapMarker();
            }, 100);
            return;
        }

        const initialLat = appState.location.lat || 0;
        const initialLng = appState.location.lng || 0;
        const initialZoom = appState.location.lat ? 16 : 2;

        try {
            appState.map = L.map('leaflet-map', { attributionControl: false }).setView([initialLat, initialLng], initialZoom);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(appState.map);

            updateMapMarker();
        } catch (e) {
            console.error("Error creating map context: ", e);
        }
    }

    let nearbyAmbulanceMarkers = [];

    function updateMapMarker() {
        if (!appState.map || appState.location.lat === null) return;

        const currentPos = [appState.location.lat, appState.location.lng];

        if (appState.mapMarker) {
            appState.mapMarker.setLatLng(currentPos);
        } else {
            const customIcon = L.divIcon({
                className: 'custom-map-icon',
                html: '<div class="marker-pulse-wrapper"><div class="marker-core"></div><div class="marker-pulse-ring"></div></div>',
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            });
            appState.mapMarker = L.marker(currentPos, { icon: customIcon }).addTo(appState.map);
        }

        if (appState.mapAccuracyCircle) {
            appState.mapAccuracyCircle.setLatLng(currentPos);
            appState.mapAccuracyCircle.setRadius(appState.location.acc);
        } else {
            appState.mapAccuracyCircle = L.circle(currentPos, {
                radius: appState.location.acc,
                color: '#ff2a5f',
                fillColor: '#ff2a5f',
                fillOpacity: 0.15,
                weight: 1.5
            }).addTo(appState.map);
        }

        // Draw Swiggy/Uber style 3D nearby ambulances on the main map
        drawNearby3DAmbulances();
    }

    function drawNearby3DAmbulances() {
        if (!appState.map || appState.location.lat === null) return;

        // Clear existing markers
        nearbyAmbulanceMarkers.forEach(m => appState.map.removeLayer(m));
        nearbyAmbulanceMarkers = [];

        const userLat = appState.location.lat;
        const userLng = appState.location.lng;

        // Generate 3 mock locations offset near user
        const offsets = [
            { lat: 0.0035, lng: 0.0035, id: "Ambulance 1 (En Route - 4 mins)" },
            { lat: -0.0042, lng: 0.0028, id: "Ambulance 2 (Standby - 300m)" },
            { lat: 0.0018, lng: -0.0045, id: "Ambulance 3 (Available - 6 mins)" }
        ];

        offsets.forEach(offset => {
            const ambLat = userLat + offset.lat;
            const ambLng = userLng + offset.lng;

            const amb3DIcon = L.divIcon({
                className: 'custom-map-icon',
                html: `
                    <div class="ambulance-3d-wrapper">
                        <div class="shadow-3d"></div>
                        <div class="ambulance-3d-box">
                            <div class="siren-3d"></div>
                        </div>
                    </div>
                `,
                iconSize: [40, 40],
                iconAnchor: [20, 20]
            });

            const marker = L.marker([ambLat, ambLng], { icon: amb3DIcon })
                .bindPopup(`<b>${offset.id}</b><br>Emergency Medical Team`)
                .addTo(appState.map);

            nearbyAmbulanceMarkers.push(marker);
        });
    }

    function recenterMap() {
        if (appState.map && appState.location.lat !== null) {
            appState.map.setView([appState.location.lat, appState.location.lng], 16);
            updateMapMarker();
        }
    }

    function copyCoordinatesToClipboard() {
        if (appState.location.lat === null) {
            showToast("GPS coordinates not acquired yet");
            return;
        }

        const coordsText = `${appState.location.lat.toFixed(6)}, ${appState.location.lng.toFixed(6)}`;
        navigator.clipboard.writeText(coordsText).then(() => {
            showToast("Coordinates copied to clipboard!");
        });
    }

    // SOS TRIGGER SYSTEM
    function setupSOSEvents() {
        sosBtn.addEventListener('click', () => triggerSOSAlertSequence());
        
        testSirenBtn.addEventListener('click', () => {
            initAudio();
            toggleSiren();
        });

        cancelSosBtn.addEventListener('click', abortSOSAlert);
        muteSirenBtn.addEventListener('click', () => toggleSiren());
        terminateSosBtn.addEventListener('click', stopSOSAlertBroadcast);

        shareNativeBtn.addEventListener('click', shareSOSAlertNative);
        shareWhatsappBtn.addEventListener('click', shareSOSAlertWhatsapp);
        shareSmsBtn.addEventListener('click', shareSOSAlertSMS);
        copySosLinkBtn.addEventListener('click', copySOSAlertMessage);
    }

    function triggerSOSAlertSequence(skipCountdown = false) {
        initAudio();
        stopAIVoice(); // Stop any reading AI voice before alarm
        forceAccurateGPSLock(); // Immediately force high-accuracy satellite GPS lock
        
        sosOverlay.classList.remove('hidden');
        countdownView.classList.remove('hidden');
        activeAlertView.classList.add('hidden');

        if (skipCountdown) {
            activateSOSMode();
            return;
        }

        appState.sosCountdownVal = 3;
        countdownNum.textContent = appState.sosCountdownVal;
        countdownNum.style.animation = 'none';
        void countdownNum.offsetWidth; 
        countdownNum.style.animation = 'countdownScale 1s infinite linear';

        appState.sosCountdownTimer = setInterval(() => {
            appState.sosCountdownVal--;
            if (appState.sosCountdownVal > 0) {
                countdownNum.textContent = appState.sosCountdownVal;
                countdownNum.style.animation = 'none';
                void countdownNum.offsetWidth;
                countdownNum.style.animation = 'countdownScale 1s infinite linear';
            } else {
                clearInterval(appState.sosCountdownTimer);
                activateSOSMode();
            }
        }, 1000);
    }

    function abortSOSAlert() {
        if (appState.sosCountdownTimer) {
            clearInterval(appState.sosCountdownTimer);
        }
        sosOverlay.classList.add('hidden');
    }

    function activateSOSMode() {
        appState.sosIsActive = true;
        countdownView.classList.add('hidden');
        activeAlertView.classList.remove('hidden');

        startSiren();

        if (appState.location.lat !== null) {
            alertCoordsVal.textContent = `${appState.location.lat.toFixed(6)}, ${appState.location.lng.toFixed(6)} (±${appState.location.acc}m)`;
        } else {
            alertCoordsVal.textContent = "Locating GPS...";
            if ('geolocation' in navigator) {
                navigator.geolocation.getCurrentPosition((pos) => {
                    appState.location.lat = pos.coords.latitude;
                    appState.location.lng = pos.coords.longitude;
                    appState.location.acc = Math.round(pos.coords.accuracy);
                    alertCoordsVal.textContent = `${appState.location.lat.toFixed(6)}, ${appState.location.lng.toFixed(6)} (±${appState.location.acc}m)`;
                }, null, { enableHighAccuracy: true, timeout: 3000 });
            }
        }

        // Publish emergency packet to backend API
        broadcastAlertState();

        // Update Lock Screen banner to emergency mode
        if (window.updateGuardianLockscreenBanner) {
            window.updateGuardianLockscreenBanner(true);
        }

        // Start polling dispatch status
        startStatusPolling();

        // 🚨 AUTOMATIC SMS DISPATCH TO CONFIGURED EMERGENCY CONTACTS
        autoDispatchEmergencySMS();
    }

    async function broadcastAlertState() {
        if (!appState.sosIsActive) return;
        
        const payload = {
            name: appState.medicalId.name || "Emergency User",
            phone: appState.contacts.length > 0 ? appState.contacts[0].phone : "Not Available",
            coordinates: {
                lat: appState.location.lat || 0,
                lng: appState.location.lng || 0
            },
            accuracy: appState.location.acc || 0,
            medicalId: appState.medicalId,
            contacts: appState.contacts,
            aiContext: appState.latestAiDiagnostic
        };

        try {
            const res = await fetch(getApiUrl('/api/alerts'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (res.ok) {
                const data = await res.json();
                appState.serverAlertId = data.alertId;
            }
        } catch (e) {
            console.warn("Could not register SOS on dispatch server. Running local-only mode.", e);
        }
    }

    async function stopSOSAlertBroadcast() {
        stopStatusPolling();
        stopAmbulanceTracking();
        stopSiren();
        appState.sosIsActive = false;
        sosOverlay.classList.add('hidden');
        showToast("You are marked as safe. Alarm deactivated.");

        // Reset Lock Screen banner to normal shield mode
        if (window.updateGuardianLockscreenBanner) {
            window.updateGuardianLockscreenBanner(false);
        }

        // Clear diagnostic context
        appState.latestAiDiagnostic = null;

        // Post resolution to server
        if (appState.serverAlertId) {
            try {
                await fetch(getApiUrl(`/api/alerts/${appState.serverAlertId}/status`), {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ status: "Resolved" })
                });
                appState.serverAlertId = null;
            } catch (e) {
                console.error("Failed to post resolved status to server", e);
            }
        }
    }

    // KEYBOARD SHORTCUTS
    function setupKeyboardShortcuts() {
        window.addEventListener('keydown', (e) => {
            // Panic Shortcut: Ctrl + Shift + S triggers immediate SOS
            if (e.ctrlKey && e.shiftKey && e.key.toUpperCase() === 'S') {
                e.preventDefault();
                if (!appState.sosIsActive) {
                    triggerSOSAlertSequence(true); // skips countdown
                    showToast("PANIC SHORTCUT TRIGGERED! SOS ACTIVE.");
                }
            }

            // Abort Shortcut: Escape closes modals or cancels alerts
            if (e.key === 'Escape') {
                if (!sosOverlay.classList.contains('hidden') && activeAlertView.classList.contains('hidden')) {
                    abortSOSAlert();
                }
                if (appState.breathingState.active) {
                    stopBreathingExercise();
                }
                contactModal.classList.add('hidden');
            }
        });
    }

    // BROADCASTING OPTIONS & FORMATTERS
    function generateEmergencyMessage() {
        const bloodInfo = appState.medicalId.blood !== 'Unknown' ? `\nBlood Group: ${appState.medicalId.blood}` : '';
        
        let aiPrepend = '';
        if (appState.latestAiDiagnostic) {
            const cat = appState.latestAiDiagnostic.category || "EMERGENCY";
            const sum = appState.latestAiDiagnostic.summary || "Assistance needed.";
            aiPrepend = `\nAI Diagnosis: ${cat} - ${sum}\n`;
        }

        let locDetails = 'GPS Location Unavailable';
        if (appState.location.lat !== null) {
            const latStr = appState.location.lat.toFixed(6);
            const lngStr = appState.location.lng.toFixed(6);
            const accStr = appState.location.acc ? ` (Accuracy: ±${appState.location.acc}m)` : '';
            const addrStr = appState.location.address ? `\n📍 Area: ${appState.location.address}` : '';
            const mapUrl = `https://www.google.com/maps?q=${latStr},${lngStr}&z=19`;

            locDetails = `${addrStr}\n📌 GPS: ${latStr}, ${lngStr}${accStr}\n🗺️ Google Maps Live Pin:\n${mapUrl}`;
        }

        return `🚨 EMERGENCY SOS ALERT 🚨\nGuardianSOS Alert from: ${appState.medicalId.name || 'Emergency User'}${bloodInfo}${aiPrepend}\n\nI need immediate assistance! Track my exact live location:\n${locDetails}\n\n(Sent via GuardianSOS Safety Shield)`;
    }

    function shareSOSAlertNative() {
        const messageText = generateEmergencyMessage();
        
        if (navigator.share) {
            navigator.share({
                title: 'GuardianSOS Emergency Alert',
                text: messageText
            }).then(() => {
                showToast("SOS Alert shared successfully");
            }).catch((err) => {
                console.log("Native Share canceled or failed: ", err);
            });
        } else {
            showToast("Native Sharing not supported on this device. Use other share channels.");
        }
    }

    // CLEAN PHONE NUMBER HELPER
    function cleanPhoneNumber(phone) {
        if (!phone) return '';
        return phone.replace(/[^0-9+]/g, '');
    }

    // ROBUST SMS DISPATCH (Works cleanly on Android, iOS, Capacitor WebView & Desktop)
    function triggerSmsDispatch(smsUrl) {
        try {
            const link = document.createElement('a');
            link.href = smsUrl;
            link.target = '_top';
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            setTimeout(() => {
                if (link.parentNode) link.parentNode.removeChild(link);
            }, 600);
        } catch (err) {
            console.warn("SMS link click failed, falling back to location.href", err);
            window.location.href = smsUrl;
        }
    }

    function shareSOSAlertWhatsapp(targetPhone = null) {
        const messageText = encodeURIComponent(generateEmergencyMessage());
        let phoneStr = '';
        if (targetPhone) {
            phoneStr = cleanPhoneNumber(targetPhone);
        } else if (appState.contacts.length > 0) {
            phoneStr = cleanPhoneNumber(appState.contacts[0].phone);
        }
        
        let whatsappUrl = phoneStr 
            ? `https://api.whatsapp.com/send?phone=${phoneStr}&text=${messageText}`
            : `https://api.whatsapp.com/send?text=${messageText}`;
        window.open(whatsappUrl, '_blank');
    }

    function shareSOSAlertSMS(targetPhone = null) {
        const messageText = encodeURIComponent(generateEmergencyMessage());
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
        
        let phoneStr = '';
        if (targetPhone) {
            phoneStr = cleanPhoneNumber(targetPhone);
        } else if (appState.contacts.length > 0) {
            const cleanedList = appState.contacts.map(c => cleanPhoneNumber(c.phone)).filter(Boolean);
            phoneStr = cleanedList.join(isIOS ? '&' : ',');
        }
        
        let smsUrl = '';
        if (phoneStr) {
            smsUrl = `sms:${phoneStr}${isIOS ? '&' : '?'}body=${messageText}`;
        } else {
            smsUrl = `sms:${isIOS ? '&' : '?'}body=${messageText}`;
        }
        
        triggerSmsDispatch(smsUrl);
    }

    // RENDER QUICK CONTACT ACTION BUTTONS IN ACTIVE SOS OVERLAY
    function renderDynamicContactButtons(contacts) {
        const container = document.getElementById('dynamic-contacts-channels');
        if (!container) return;

        if (!contacts || contacts.length === 0) {
            container.innerHTML = `
                <div style="padding: 10px; background: rgba(239, 68, 68, 0.1); border: 1px dashed rgba(239, 68, 68, 0.3); border-radius: 8px; font-size: 13px; color: #fca5a5; text-align: center;">
                    <i class="fa-solid fa-triangle-exclamation"></i> No emergency contacts saved. 
                    <a href="javascript:void(0)" id="quick-add-contact-btn" style="color: #60a5fa; text-decoration: underline; margin-left: 4px; font-weight: 600;">Add Contact Now</a>
                </div>
            `;
            const quickAddBtn = document.getElementById('quick-add-contact-btn');
            if (quickAddBtn) {
                quickAddBtn.addEventListener('click', () => {
                    stopSOSAlertBroadcast();
                    switchTab('contacts');
                    openContactModal();
                });
            }
            return;
        }

        container.innerHTML = contacts.map(c => `
            <div style="background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(255, 255, 255, 0.12); border-radius: 10px; padding: 10px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <div style="text-align: left; overflow: hidden; flex: 1;">
                    <div style="font-weight: 600; font-size: 13px; color: #fff; white-space: nowrap; text-overflow: ellipsis; overflow: hidden;">
                        <i class="fa-solid fa-user-shield" style="color: #38bdf8; margin-right: 4px;"></i> ${escapeHTML(c.name || 'Contact')} 
                        <span style="font-size: 11px; padding: 2px 6px; background: rgba(59, 130, 246, 0.2); border-radius: 4px; color: #93c5fd;">${escapeHTML(c.relation || 'Emergency')}</span>
                    </div>
                    <div style="font-size: 12px; color: #94a3b8; font-family: monospace; margin-top: 2px;">${escapeHTML(c.phone)}</div>
                </div>
                <div style="display: flex; gap: 6px; flex-shrink: 0;">
                    <button class="channel-btn dynamic-sms-btn" data-phone="${escapeHTML(c.phone)}" style="padding: 7px 11px; font-size: 12px; background: #2563eb; color: #fff; border: none; border-radius: 6px; cursor: pointer;" title="Send SMS">
                        <i class="fa-solid fa-comment-sms"></i> SMS
                    </button>
                    <button class="channel-btn dynamic-wa-btn" data-phone="${escapeHTML(c.phone)}" style="padding: 7px 11px; font-size: 12px; background: #16a34a; color: #fff; border: none; border-radius: 6px; cursor: pointer;" title="WhatsApp">
                        <i class="fa-brands fa-whatsapp"></i> WA
                    </button>
                    <a href="tel:${escapeHTML(c.phone)}" class="channel-btn" style="padding: 7px 11px; font-size: 12px; background: rgba(255,255,255,0.12); color: #fff; border: 1px solid rgba(255,255,255,0.2); border-radius: 6px; text-decoration: none;" title="Call">
                        <i class="fa-solid fa-phone"></i>
                    </a>
                </div>
            </div>
        `).join('');

        // Attach listeners
        container.querySelectorAll('.dynamic-sms-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const phone = e.currentTarget.getAttribute('data-phone');
                shareSOSAlertSMS(phone);
            });
        });

        container.querySelectorAll('.dynamic-wa-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const phone = e.currentTarget.getAttribute('data-phone');
                shareSOSAlertWhatsapp(phone);
            });
        });
    }

    // AUTOMATIC EMERGENCY SMS DISPATCH TO CONFIGURED CONTACTS
    function autoDispatchEmergencySMS() {
        const contacts = appState.contacts || [];
        const statusRow = document.getElementById('alert-sms-status-val');

        if (contacts.length === 0) {
            console.warn("[SOS Dispatch] No emergency contacts configured.");
            if (statusRow) {
                statusRow.className = 'val text-warning';
                statusRow.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> No Contacts Configured';
            }
            renderDynamicContactButtons([]);
            showToast("⚠️ Note: No emergency contacts configured! Add numbers in Contacts tab.", 4000);
            return;
        }

        const primary = contacts[0];
        if (statusRow) {
            statusRow.className = 'val status-green';
            statusRow.innerHTML = `<i class="fa-solid fa-paper-plane animate-pulse"></i> Dispatched to ${escapeHTML(primary.name || 'Primary Contact')} (${escapeHTML(primary.phone)})`;
        }

        renderDynamicContactButtons(contacts);

        showToast(`🚨 Auto SOS: Dispatching SMS to ${primary.name || 'Emergency Contact'} (${primary.phone})!`, 4000);

        // Auto trigger device SMS intent with contact's phone and emergency details
        setTimeout(() => {
            shareSOSAlertSMS();
        }, 500);
    }

    function copySOSAlertMessage() {
        const messageText = generateEmergencyMessage();
        navigator.clipboard.writeText(messageText).then(() => {
            showToast("Emergency message copied to clipboard!");
        });
    }

    // ==========================================
    // AI SAFETY RESPONSE & VOICE CONTROLS
    // ==========================================

    function setupAIEvents() {
        // Toggle Settings Key Collapsible
        aiSettingsToggle.addEventListener('click', () => {
            aiSettingsToggle.classList.toggle('active');
            aiSettingsBody.classList.toggle('hidden');
        });

        // Save key
        saveKeyBtn.addEventListener('click', () => {
            const keyVal = geminiKeyInput.value.trim();
            if (keyVal) {
                appState.geminiApiKey = keyVal;
                localStorage.setItem('gemini_api_key', keyVal);
                showToast("API key saved locally.");
                syncWithBackendKeyStatus();
            } else {
                appState.geminiApiKey = '';
                localStorage.removeItem('gemini_api_key');
                showToast("API key removed.");
                syncWithBackendKeyStatus();
            }
        });

        // Trigger AI message send
        aiSendMsgBtn.addEventListener('click', submitUserChatMessage);
        aiChatInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') submitUserChatMessage();
        });

        // Suggestion Chips
        suggestionChips.forEach(chip => {
            chip.addEventListener('click', () => {
                aiChatInput.value = chip.getAttribute('data-msg');
                submitUserChatMessage();
            });
        });

        // Speech-to-Text Voice Typing
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRecognition) {
            const dictationRec = new SpeechRecognition();
            dictationRec.lang = 'en-US';
            dictationRec.interimResults = false;

            aiMicInputBtn.addEventListener('click', () => {
                stopAIVoice();
                if (aiMicInputBtn.classList.contains('active-mic')) {
                    dictationRec.stop();
                } else {
                    dictationRec.start();
                    aiMicInputBtn.classList.add('active-mic');
                    aiChatInput.placeholder = "Listening to voice...";
                }
            });

            dictationRec.onresult = (e) => {
                const text = e.results[0][0].transcript;
                aiChatInput.value = text;
            };

            dictationRec.onend = () => {
                aiMicInputBtn.classList.remove('active-mic');
                aiChatInput.placeholder = "Describe emergency scene...";
            };
        } else {
            aiMicInputBtn.style.display = 'none';
        }

        // Multimodal Image Scanning (Vision)
        aiUploadImgBtn.addEventListener('click', () => {
            aiVisionFile.click();
        });

        aiVisionFile.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = async () => {
                const base64Data = reader.result;
                addUserMessage("Incident Scene Photo Uploaded", true);
                
                // Trigger AI analysis
                showTypingIndicator();
                try {
                    const res = await fetch(getApiUrl('/api/ai/vision'), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ base64Image: base64Data, context: appState.medicalId })
                    });
                    const data = await res.json();
                    renderAiCardResponse(data.result);
                } catch(err) {
                    console.error("AI vision request error:", err);
                    renderAiCardResponse(null);
                } finally {
                    hideTypingIndicator();
                }
            };
        });

        // Multimodal Ambient Audio Recording
        aiRecordAudioBtn.addEventListener('click', toggleAmbientSoundListen);

        // Voice activation toggle
        voiceTriggerToggle.addEventListener('change', (e) => {
            appState.voiceTriggerActive = e.target.checked;
            localStorage.setItem('voice_trigger_active', JSON.stringify(appState.voiceTriggerActive));
            if (appState.voiceTriggerActive) {
                initVoiceTrigger();
                showToast("Voice trigger activated. Listening in background.");
            } else {
                if (appState.voiceRecognition) {
                    appState.voiceRecognition.stop();
                }
                showToast("Voice trigger deactivated.");
            }
        });
    }

    async function syncWithBackendKeyStatus() {
        apiStatusIndicator.textContent = "Checking Server API status...";
        apiStatusIndicator.className = "api-status-badge";
        
        try {
            // First check local API key
            if (appState.geminiApiKey) {
                apiStatusIndicator.textContent = "Connected (Local API Key)";
                apiStatusIndicator.className = "api-status-badge connected";
                return;
            }

            const res = await fetch(getApiUrl('/api/ai/status'));
            const data = await res.json();
            if (data.hasApiKey) {
                apiStatusIndicator.textContent = "Connected (Server API Key)";
                apiStatusIndicator.className = "api-status-badge connected";
            } else {
                apiStatusIndicator.textContent = "Demo Mode (Offline Local Heuristics Active)";
                apiStatusIndicator.className = "api-status-badge demo";
            }
        } catch(e) {
            apiStatusIndicator.textContent = "Offline (Local Fallbacks Active)";
            apiStatusIndicator.className = "api-status-badge demo";
        }
    }

    // Submit user message to chat log
    function submitUserChatMessage() {
        const text = aiChatInput.value.trim();
        if (!text) return;

        addUserMessage(text);
        aiChatInput.value = '';

        // Request AI Safety Response
        queryAISafetyExpert(text);
    }

    function addUserMessage(text, isFile = false) {
        const bubble = document.createElement('div');
        bubble.className = 'chat-bubble user-message';
        bubble.innerHTML = `
            <div class="avatar"><i class="fa-solid fa-user"></i></div>
            <div class="msg-content">
                <p>${isFile ? '<i class="fa-solid fa-paperclip"></i> ' : ''}${escapeHTML(text)}</p>
            </div>
        `;
        aiChatLog.appendChild(bubble);
        scrollChatToBottom();
    }

    async function queryAISafetyExpert(message) {
        showTypingIndicator();
        stopAIVoice();

        try {
            const res = await fetch(getApiUrl('/api/ai/chat'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message, context: appState.medicalId })
            });
            const data = await res.json();
            renderAiCardResponse(data.result);
        } catch (e) {
            console.error("AI chat query error:", e);
            renderAiCardResponse(null); // Fallback card
        } finally {
            hideTypingIndicator();
        }
    }

    function renderAiCardResponse(jsonString) {
        let parsed = null;
        try {
            parsed = JSON.parse(jsonString);
        } catch (e) {
            // Unparsed fallback
            parsed = {
                category: "EMERGENCY TRIAGE",
                severity: "HIGH",
                summary: jsonString || "I am analyzing your situation. Please be ready to alert first responders.",
                guidance: [
                    "Evaluate your current position for hazards.",
                    "If you feel you are in danger, use the 'Trigger SOS Now' button.",
                    "Wait in a well lit place if security threat is suspected."
                ]
            };
        }

        // Cache diagnostics for the SOS packet pre-fill
        appState.latestAiDiagnostic = parsed;

        const bubble = document.createElement('div');
        bubble.className = 'chat-bubble ai-message';
        
        const severityClass = parsed.severity ? parsed.severity.toLowerCase() : 'high';
        
        // Build bullet instructions HTML
        let bulletsHTML = '';
        if (parsed.guidance && parsed.guidance.length > 0) {
            bulletsHTML = `
                <div class="diagnostic-guidance">
                    ${parsed.guidance.map(step => `
                        <div class="diagnostic-guidance-step">
                            <i class="fa-solid fa-shield-halved"></i>
                            <span>${escapeHTML(step)}</span>
                        </div>
                    `).join('')}
                </div>
            `;
        }

        bubble.innerHTML = `
            <div class="avatar"><i class="fa-solid fa-robot"></i></div>
            <div class="msg-content" style="width: 100%;">
                <p><strong>Guardian AI Assessment:</strong></p>
                <div class="ai-diagnostic-card">
                    <div class="diagnostic-header ${severityClass}">
                        <span>${escapeHTML(parsed.category || "Safety Alert")}</span>
                        <span>Level: ${escapeHTML(parsed.severity || "HIGH")}</span>
                    </div>
                    <p style="margin-top: 4px; font-weight: 500;">${escapeHTML(parsed.summary)}</p>
                    ${bulletsHTML}
                    <div class="diagnostic-actions">
                        <button class="secondary-btn listen-tts-btn"><i class="fa-solid fa-volume-high"></i> Listen</button>
                        <button class="primary-btn ai-trigger-sos-btn"><i class="fa-solid fa-truck-medical"></i> Trigger SOS</button>
                    </div>
                </div>
            </div>
        `;

        aiChatLog.appendChild(bubble);
        scrollChatToBottom();

        // Hook Card Buttons
        const listenBtn = bubble.querySelector('.listen-tts-btn');
        const triggerSosBtn = bubble.querySelector('.ai-trigger-sos-btn');

        listenBtn.addEventListener('click', () => {
            const stepsText = parsed.guidance ? parsed.guidance.join('. ') : '';
            speakAIVoice(`${parsed.summary}. ${stepsText}`);
        });

        triggerSosBtn.addEventListener('click', () => {
            triggerSOSAlertSequence();
        });
    }

    function showTypingIndicator() {
        typingIndicator.classList.remove('hidden');
        scrollChatToBottom();
    }

    function hideTypingIndicator() {
        typingIndicator.classList.add('hidden');
    }

    function scrollChatToBottom() {
        aiChatLog.scrollTop = aiChatLog.scrollHeight;
    }

    // Text-to-Speech crisis assistance
    function speakAIVoice(text) {
        if (appState.isSpeaking) {
            stopAIVoice();
            return;
        }

        if (appState.speechSynthesizer) {
            appState.speechSynthesizer.cancel(); // Clear queue
            appState.activeSpeechUtterance = new SpeechSynthesisUtterance(text);
            appState.activeSpeechUtterance.rate = 1.0;
            
            appState.activeSpeechUtterance.onend = () => {
                appState.isSpeaking = false;
                document.querySelectorAll('.listen-tts-btn').forEach(btn => {
                    btn.innerHTML = '<i class="fa-solid fa-volume-high"></i> Listen';
                });
            };

            appState.speechSynthesizer.speak(appState.activeSpeechUtterance);
            appState.isSpeaking = true;

            // Update speak icons
            document.querySelectorAll('.listen-tts-btn').forEach(btn => {
                btn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i> Stop';
            });
        }
    }

    function stopAIVoice() {
        if (appState.speechSynthesizer && appState.isSpeaking) {
            appState.speechSynthesizer.cancel();
            appState.isSpeaking = false;
            document.querySelectorAll('.listen-tts-btn').forEach(btn => {
                btn.innerHTML = '<i class="fa-solid fa-volume-high"></i> Listen';
            });
        }
    }

    // Continuous voice trigger "help help help" activation
    function initVoiceTriggerIfNeeded() {
        if (appState.voiceTriggerActive) {
            initVoiceTrigger();
        }
    }

    function initVoiceTrigger() {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) return;

        try {
            appState.voiceRecognition = new SpeechRecognition();
            appState.voiceRecognition.continuous = true;
            appState.voiceRecognition.interimResults = false;
            appState.voiceRecognition.lang = 'en-US';

            appState.voiceRecognition.onresult = (e) => {
                const transcript = e.results[e.results.length - 1][0].transcript.toLowerCase();
                console.log("[Voice Trigger Matcher] Heard:", transcript);

                if (transcript.includes('help help help') || transcript.includes('activate emergency') || transcript.includes('danger danger')) {
                    if (!appState.sosIsActive) {
                        speakAIVoice("Emergency voice trigger detected. Initiating GuardianSOS in 3 seconds.");
                        setTimeout(() => {
                            triggerSOSAlertSequence();
                        }, 2500);
                    }
                }
            };

            appState.voiceRecognition.onend = () => {
                // Restart continuously if toggle still on
                if (appState.voiceTriggerActive && !appState.sosIsActive) {
                    try {
                        appState.voiceRecognition.start();
                    } catch(err) {}
                }
            };

            appState.voiceRecognition.start();
        } catch(e) {
            console.error("Failed to initialize background voice triggers", e);
        }
    }

    // Multimodal Sound Environment Listening
    async function toggleAmbientSoundListen() {
        if (appState.isRecordingAmbient) return; // Wait to complete

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            appState.ambientAudioChunks = [];
            
            // Create MediaRecorder
            appState.ambientRecorder = new MediaRecorder(stream);
            appState.ambientRecorder.ondataavailable = (e) => {
                appState.ambientAudioChunks.push(e.data);
            };

            appState.ambientRecorder.onstop = async () => {
                const audioBlob = new Blob(appState.ambientAudioChunks, { type: 'audio/webm' });
                
                // Read blob as base64
                const reader = new FileReader();
                reader.readAsDataURL(audioBlob);
                reader.onload = async () => {
                    const base64Data = reader.result;
                    addUserMessage("Ambient Audio Clip Captured", true);

                    showTypingIndicator();
                    try {
                        const res = await fetch(getApiUrl('/api/ai/audio'), {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ base64Audio: base64Data, context: appState.medicalId })
                        });
                        const data = await res.json();
                        renderAiCardResponse(data.result);
                    } catch(err) {
                        console.error("AI audio request error:", err);
                        renderAiCardResponse(null);
                    } finally {
                        hideTypingIndicator();
                    }
                };

                // Stop mic stream
                stream.getTracks().forEach(track => track.stop());
                
                aiRecordAudioBtn.classList.remove('listening');
                aiRecordAudioBtn.innerHTML = '<i class="fa-solid fa-microphone"></i> Sound Listen';
                appState.isRecordingAmbient = false;
            };

            // Start 5 second recording
            appState.ambientRecorder.start();
            appState.isRecordingAmbient = true;
            aiRecordAudioBtn.classList.add('listening');
            aiRecordAudioBtn.innerHTML = '<i class="fa-solid fa-microphone-lines animate-pulse-mic"></i> Listening (5s)';

            setTimeout(() => {
                if (appState.ambientRecorder && appState.ambientRecorder.state !== 'inactive') {
                    appState.ambientRecorder.stop();
                }
            }, 5000);

        } catch (err) {
            console.error("Media recorder microphone access error:", err);
            showToast("Microphone access denied. Cannot analyze ambient sound.");
        }
    }

    // ==========================================
    // BOX BREATHING / CALMING TIMERS
    // ==========================================

    function setupBreathingEvents() {
        openPanicBreathingBtn.addEventListener('click', startBreathingExercise);
        closeBreathingBtn.addEventListener('click', stopBreathingExercise);
        
        breathingMusicBtn.addEventListener('click', () => {
            appState.breathingState.soundEnabled = !appState.breathingState.soundEnabled;
            if (appState.breathingState.soundEnabled) {
                breathingMusicBtn.innerHTML = '<i class="fa-solid fa-volume-high"></i> Calming Sound Active';
                breathingMusicBtn.classList.remove('secondary-btn');
                breathingMusicBtn.classList.add('primary-btn');
            } else {
                breathingMusicBtn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i> Calming Sound Muted';
                breathingMusicBtn.classList.remove('primary-btn');
                breathingMusicBtn.classList.add('secondary-btn');
                stopCalmingDrone();
            }
        });
    }

    function startBreathingExercise() {
        stopAIVoice();
        panicBreathingModal.classList.remove('hidden');
        
        const state = appState.breathingState;
        state.active = true;
        state.phase = 0; // Inhale
        state.timerVal = 4;

        updateBreathingUI();
        initCalmingDrone();

        state.intervalId = setInterval(() => {
            state.timerVal--;
            
            if (state.timerVal <= 0) {
                // Change phase
                state.phase = (state.phase + 1) % 4;
                state.timerVal = 4;
                
                // Adjust audio hum pitch sync'd with phase
                modulateCalmingDronePitch();
            }

            updateBreathingUI();
        }, 1000);
    }

    function stopBreathingExercise() {
        const state = appState.breathingState;
        state.active = false;
        if (state.intervalId) {
            clearInterval(state.intervalId);
            state.intervalId = null;
        }
        stopCalmingDrone();
        panicBreathingModal.classList.add('hidden');
        
        // Reset classes
        breathingCircle.className = 'breathing-circle';
        document.querySelector('.breathing-circle-glow').className = 'breathing-circle-glow';
    }

    function updateBreathingUI() {
        const state = appState.breathingState;
        breathingTimerNum.textContent = state.timerVal;
        
        const glowCircle = document.querySelector('.breathing-circle-glow');

        // Phase labels: 0: Inhale, 1: Hold, 2: Exhale, 3: Hold
        switch (state.phase) {
            case 0:
                breathingInstruction.textContent = "Breathe In...";
                breathingInstruction.style.color = '#34d399'; // Green
                breathingCircle.className = 'breathing-circle inhale';
                glowCircle.className = 'breathing-circle-glow inhale';
                break;
            case 1:
                breathingInstruction.textContent = "Hold Breath...";
                breathingInstruction.style.color = '#60a5fa'; // Blue
                breathingCircle.className = 'breathing-circle hold';
                glowCircle.className = 'breathing-circle-glow hold';
                break;
            case 2:
                breathingInstruction.textContent = "Breathe Out...";
                breathingInstruction.style.color = '#f472b6'; // Pink
                breathingCircle.className = 'breathing-circle exhale';
                glowCircle.className = 'breathing-circle-glow exhale';
                break;
            case 3:
                breathingInstruction.textContent = "Hold Breath...";
                breathingInstruction.style.color = '#60a5fa';
                breathingCircle.className = 'breathing-circle exhale';
                glowCircle.className = 'breathing-circle-glow exhale';
                break;
        }
    }

    // Audio Drone Sound Engine for panic calming
    function initCalmingDrone() {
        const state = appState.breathingState;
        if (!state.soundEnabled) return;

        try {
            if (!state.audioCtx) {
                state.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            }
            const ctx = state.audioCtx;
            if (ctx.state === 'suspended') {
                ctx.resume();
            }

            state.osc = ctx.createOscillator();
            state.gainNode = ctx.createGain();

            // Low frequency sine hum
            state.osc.type = 'sine';
            state.osc.frequency.setValueAtTime(150, ctx.currentTime); // Base Freq

            state.gainNode.gain.setValueAtTime(0.001, ctx.currentTime);
            state.gainNode.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 1);

            state.osc.connect(state.gainNode);
            state.gainNode.connect(ctx.destination);
            
            state.osc.start();
        } catch(e) {
            console.error("Audio breathing synth failure", e);
        }
    }

    function modulateCalmingDronePitch() {
        const state = appState.breathingState;
        if (!state.soundEnabled || !state.osc) return;

        const ctx = state.audioCtx;
        
        // Modulate hum frequency depending on breathing phase
        switch (state.phase) {
            case 0: // Inhale: Rise frequency up to 180Hz
                state.osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 4);
                break;
            case 1: // Hold: Remain steady 180Hz
                state.osc.frequency.setValueAtTime(180, ctx.currentTime);
                break;
            case 2: // Exhale: Fall frequency down to 130Hz
                state.osc.frequency.exponentialRampToValueAtTime(130, ctx.currentTime + 4);
                break;
            case 3: // Hold: Remain steady 130Hz
                state.osc.frequency.setValueAtTime(130, ctx.currentTime);
                break;
        }
    }

    function stopCalmingDrone() {
        const state = appState.breathingState;
        try {
            if (state.osc) {
                state.osc.stop();
                state.osc.disconnect();
                state.osc = null;
            }
            if (state.gainNode) {
                state.gainNode.disconnect();
                state.gainNode = null;
            }
        } catch(e) {
            console.error("Calming drone teardown error", e);
        }
    }

    // HELPER UTILITIES
    function escapeHTML(str) {
        if (!str) return '';
        return str.replace(/[&<>'"]/g, 
            tag => ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                "'": '&#39;',
                '"': '&quot;'
            }[tag] || tag)
        );
    }

    function showToast(message) {
        const toast = document.createElement('div');
        toast.className = 'toast-notification';
        toast.textContent = message;
        
        if (!document.getElementById('toast-styles')) {
            const style = document.createElement('style');
            style.id = 'toast-styles';
            style.textContent = `
                .toast-notification {
                    position: absolute;
                    bottom: 90px;
                    left: 50%;
                    transform: translateX(-50%) translateY(20px);
                    background: rgba(14, 16, 27, 0.95);
                    border: 1px solid var(--border-color);
                    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
                    color: white;
                    padding: 12px 24px;
                    border-radius: 50px;
                    font-size: 13px;
                    font-weight: 600;
                    z-index: 1000;
                    pointer-events: none;
                    opacity: 0;
                    transition: transform 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275), opacity 0.3s ease;
                }
                .toast-notification.show {
                    transform: translateX(-50%) translateY(0);
                    opacity: 1;
                }
                .custom-map-icon {
                    background: none !important;
                    border: none !important;
                }
                .marker-pulse-wrapper {
                    position: relative;
                    width: 24px;
                    height: 24px;
                }
                .marker-core {
                    width: 12px;
                    height: 12px;
                    background-color: var(--color-primary);
                    border: 2px solid white;
                    border-radius: 50%;
                    position: absolute;
                    top: 6px;
                    left: 6px;
                    z-index: 5;
                    box-shadow: 0 0 8px rgba(255, 42, 95, 0.8);
                }
                .marker-pulse-ring {
                    width: 24px;
                    height: 24px;
                    border: 2.5px solid var(--color-primary);
                    border-radius: 50%;
                    position: absolute;
                    top: 0;
                    left: 0;
                    opacity: 0;
                    animation: mapIconPulse 1.8s ease-out infinite;
                }
                @keyframes mapIconPulse {
                    0% { transform: scale(0.4); opacity: 0; }
                    50% { opacity: 0.8; }
                    100% { transform: scale(1.5); opacity: 0; }
                }
            `;
            document.head.appendChild(style);
        }

        document.querySelector('.app-container').appendChild(toast);
        
        setTimeout(() => {
            toast.classList.add('show');
        }, 50);

        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => {
                toast.remove();
            }, 300);
        }, 2500);
    }

    // ==========================================
    // PHASE 2 Safety Features Logic
    // ==========================================
    let clientPollInterval = null;
    let ringerHandle = null;
    let fakeCallTimer = null;
    let fakeCallTimeVal = 0;

    let outgoingRingerHandle = null;
    let outgoingCallTimerInterval = null;
    let outgoingCallSeconds = 0;

    let trackingRouteLine = null;
    let trackingAmbulanceMarker = null;
    let trackingUserMarker = null;

    function setupPhase2Events() {
        // Dashboard fake call trigger
        const fakeCallBtn = document.getElementById('trigger-fake-call-dashboard-btn');
        if (fakeCallBtn) {
            fakeCallBtn.addEventListener('click', triggerFakeCall);
        }

        // Fake call overlay buttons
        document.getElementById('decline-call-btn').addEventListener('click', declineFakeCall);
        document.getElementById('accept-call-btn').addEventListener('click', acceptFakeCall);
        document.getElementById('end-call-btn').addEventListener('click', endFakeCall);

        // Outgoing call overlay buttons
        const endOutgoingCallBtn = document.getElementById('end-outgoing-call-btn');
        if (endOutgoingCallBtn) {
            endOutgoingCallBtn.addEventListener('click', endOutgoingCall);
        }

        // Outgoing call to responder (ambulance screen)
        const callResponderBtn = document.querySelector('.call-responder-btn');
        if (callResponderBtn) {
            callResponderBtn.addEventListener('click', (e) => {
                e.preventDefault();
                startOutgoingCallSimulation("Paramedics Team (Station 4)", "+1 555-0199");
            });
        }

        // Cancel tracking safe button
        const cancelTrackingBtn = document.getElementById('cancel-tracking-safe-btn');
        if (cancelTrackingBtn) {
            cancelTrackingBtn.addEventListener('click', stopSOSAlertBroadcastFromTracking);
        }

        // Optional Tracking actions
        document.getElementById('banner-track-btn').addEventListener('click', () => {
            startAmbulanceTracking();
        });
        document.getElementById('minimize-tracking-btn').addEventListener('click', () => {
            minimizeAmbulanceTracking();
        });

        // Local Simulation trigger
        const simulateDispatchBtn = document.getElementById('simulate-dispatch-btn');
        if (simulateDispatchBtn) {
            simulateDispatchBtn.addEventListener('click', runLocalDispatchSimulation);
        }

        // Dashboard Ambulance Demo trigger
        const triggerAmbulanceDemoBtn = document.getElementById('trigger-ambulance-demo-btn');
        if (triggerAmbulanceDemoBtn) {
            triggerAmbulanceDemoBtn.addEventListener('click', runLocalDispatchSimulation);
        }
    }

    function runLocalDispatchSimulation() {
        showToast("Starting Ambulance Dispatch Simulation...");
        
        // Clear countdown if running
        if (appState.sosCountdownTimer) {
            clearInterval(appState.sosCountdownTimer);
        }
        
        appState.sosIsActive = true;
        countdownView.classList.add('hidden');
        activeAlertView.classList.remove('hidden');

        // Trigger floating banner and route animations locally
        showFloatingDispatchBanner();
        initAmbulanceRouteData();
        
        // Auto open tracking overlay after 2 seconds for presentation effect
        setTimeout(() => {
            if (appState.sosIsActive && !appState.trackingIsActive) {
                startAmbulanceTracking();
                showToast("Opening Tracking Map view...");
            }
        }, 2000);
    }

    // FAKE CALL SIMULATOR
    function triggerFakeCall() {
        stopAIVoice();
        const overlay = document.getElementById('fake-call-overlay');
        overlay.classList.remove('hidden');
        document.getElementById('call-incoming-view').classList.remove('hidden');
        document.getElementById('call-active-view').classList.add('hidden');

        // Play ringing sound
        ringerHandle = playFakeRingtone();
    }

    function playFakeRingtone() {
        let ringAudioCtx = null;
        try {
            ringAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
        } catch(e) {
            console.error("Web Audio not supported", e);
            return null;
        }

        const ringInterval = setInterval(() => {
            if (ringAudioCtx.state === 'suspended') {
                ringAudioCtx.resume();
            }
            const osc1 = ringAudioCtx.createOscillator();
            const osc2 = ringAudioCtx.createOscillator();
            const gainNode = ringAudioCtx.createGain();
            
            osc1.type = 'sine';
            osc2.type = 'sine';
            osc1.frequency.setValueAtTime(440, ringAudioCtx.currentTime); // Double tone ring
            osc2.frequency.setValueAtTime(480, ringAudioCtx.currentTime);
            
            gainNode.gain.setValueAtTime(0.001, ringAudioCtx.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.2, ringAudioCtx.currentTime + 0.1);
            gainNode.gain.exponentialRampToValueAtTime(0.001, ringAudioCtx.currentTime + 1.8);
            
            osc1.connect(gainNode);
            osc2.connect(gainNode);
            gainNode.connect(ringAudioCtx.destination);
            
            osc1.start();
            osc2.start();
            
            setTimeout(() => {
                try {
                    osc1.stop();
                    osc2.stop();
                    osc1.disconnect();
                    osc2.disconnect();
                    gainNode.disconnect();
                } catch(e) {}
            }, 2000);
        }, 3500);

        return {
            stop: () => {
                clearInterval(ringInterval);
                try {
                    ringAudioCtx.close();
                } catch(e) {}
            }
        };
    }

    function declineFakeCall() {
        if (ringerHandle) {
            ringerHandle.stop();
            ringerHandle = null;
        }
        document.getElementById('fake-call-overlay').classList.add('hidden');
    }

    function acceptFakeCall() {
        if (ringerHandle) {
            ringerHandle.stop();
            ringerHandle = null;
        }
        document.getElementById('call-incoming-view').classList.add('hidden');
        document.getElementById('call-active-view').classList.remove('hidden');

        // Start call timer
        fakeCallTimeVal = 0;
        document.getElementById('call-timer').textContent = "00:00";
        
        fakeCallTimer = setInterval(() => {
            fakeCallTimeVal++;
            const mins = String(Math.floor(fakeCallTimeVal / 60)).padStart(2, '0');
            const secs = String(fakeCallTimeVal % 60).padStart(2, '0');
            document.getElementById('call-timer').textContent = `${mins}:${secs}`;
        }, 1000);

        // Speak safety escort script
        runFakeCallAIPrompt();
    }

    function runFakeCallAIPrompt() {
        const text1 = "Hello, I am tracking your location. Are you walking home?";
        const text2 = "Good. Stay in well lit areas. I can see you on the system. If you see anything suspicious, let me know, and I will dispatch patrols immediately. I'm keeping the line open.";
        const text3 = "Okay, keep walking. I'll watch the screen. Call me when you get inside.";

        speakAIVoice(text1);

        // Wait for first user speech gap
        setTimeout(() => {
            if (!document.getElementById('fake-call-overlay').classList.contains('hidden')) {
                speakAIVoice(text2);
            }
        }, 7000);

        // Wait for second user speech gap
        setTimeout(() => {
            if (!document.getElementById('fake-call-overlay').classList.contains('hidden')) {
                speakAIVoice(text3);
            }
        }, 18000);
    }

    function endFakeCall() {
        if (fakeCallTimer) {
            clearInterval(fakeCallTimer);
            fakeCallTimer = null;
        }
        stopAIVoice();
        document.getElementById('fake-call-overlay').classList.add('hidden');
    }

    // OUTGOING CALL SIMULATION
    function startOutgoingCallSimulation(name, phone) {
        stopAIVoice();
        if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
        }
        
        const overlay = document.getElementById('outgoing-call-overlay');
        const callerNameEl = document.getElementById('outgoing-caller-name');
        const callStatusEl = document.getElementById('outgoing-call-status');
        const callTimerEl = document.getElementById('outgoing-call-timer');
        
        callerNameEl.textContent = name;
        callStatusEl.textContent = "Dialing...";
        callTimerEl.textContent = "00:00";
        callTimerEl.classList.add('hidden');
        
        overlay.classList.remove('hidden');
        
        // Start synthetic dial tone
        outgoingRingerHandle = playDialTone();
        
        // After 3 seconds, connect the call
        setTimeout(() => {
            if (overlay.classList.contains('hidden')) return; // hung up before connect
            
            if (outgoingRingerHandle) {
                outgoingRingerHandle.stop();
                outgoingRingerHandle = null;
            }
            
            callStatusEl.textContent = "Connected";
            callTimerEl.classList.remove('hidden');
            
            // Start call duration timer
            outgoingCallSeconds = 0;
            if (outgoingCallTimerInterval) clearInterval(outgoingCallTimerInterval);
            outgoingCallTimerInterval = setInterval(() => {
                outgoingCallSeconds++;
                const mins = String(Math.floor(outgoingCallSeconds / 60)).padStart(2, '0');
                const secs = String(outgoingCallSeconds % 60).padStart(2, '0');
                callTimerEl.textContent = `${mins}:${secs}`;
            }, 1000);
            
            // Speech synthesis response voice
            let textToSpeak = "";
            if (name.includes("Paramedics") || name.includes("Ambulance")) {
                textToSpeak = `Hello, this is emergency responder unit station four. We see your GPS coordinates and help is on the way. Please stay calm.`;
            } else {
                textToSpeak = `Hello! I received your emergency alert location coordinates. I am calling local police now. Stay in a safe area, I will call you back!`;
            }
            speakMockVoice(textToSpeak);
            
        }, 3000);
    }

    function playDialTone() {
        let audioCtx = null;
        try {
            audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        } catch(e) {
            console.error("Web Audio not supported", e);
            return null;
        }

        const osc1 = audioCtx.createOscillator();
        const osc2 = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(440, audioCtx.currentTime); // Dual frequency ringback tone
        osc2.frequency.setValueAtTime(480, audioCtx.currentTime);
        
        gainNode.gain.setValueAtTime(0.12, audioCtx.currentTime);
        
        osc1.connect(gainNode);
        osc2.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc1.start();
        osc2.start();
        
        return {
            stop: () => {
                try {
                    osc1.stop();
                    osc2.stop();
                    audioCtx.close();
                } catch(e) {}
            }
        };
    }

    function speakMockVoice(text) {
        if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.rate = 1.0;
            window.speechSynthesis.speak(utterance);
        }
    }

    function endOutgoingCall() {
        if (outgoingRingerHandle) {
            outgoingRingerHandle.stop();
            outgoingRingerHandle = null;
        }
        
        if (outgoingCallTimerInterval) {
            clearInterval(outgoingCallTimerInterval);
            outgoingCallTimerInterval = null;
        }
        
        if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
        }
        
        const overlay = document.getElementById('outgoing-call-overlay');
        overlay.classList.add('hidden');
        showToast("Call ended");
    }

    // CLIENT STATUS POLLING
    function startStatusPolling() {
        if (clientPollInterval) clearInterval(clientPollInterval);
        
        clientPollInterval = setInterval(async () => {
            if (!appState.sosIsActive || !appState.serverAlertId) return;

            try {
                const res = await fetch(getApiUrl('/api/alerts'));
                if (res.ok) {
                    const data = await res.json();
                    const currentAlert = data.alerts.find(a => a.id === appState.serverAlertId);
                    
                    if (currentAlert) {
                        if (currentAlert.status === 'Dispatched') {
                            if (!appState.trackingIsActive) {
                                // Trigger optional floating banner, start tracking engine in background
                                showFloatingDispatchBanner();
                                initAmbulanceRouteData();
                            }
                        } else if (currentAlert.status === 'Resolved') {
                            stopSOSAlertBroadcast();
                            showToast("Dispatcher resolved this alert. Marked safe.");
                        }
                    }
                }
            } catch(e) {
                console.warn("Status polling error", e);
            }
        }, 3000);
    }

    function stopStatusPolling() {
        if (clientPollInterval) {
            clearInterval(clientPollInterval);
            clientPollInterval = null;
        }
    }

    // Optional Tracking floating card controls
    function showFloatingDispatchBanner() {
        const banner = document.getElementById('dispatched-banner');
        if (banner) banner.classList.remove('hidden');
    }

    function hideFloatingDispatchBanner() {
        const banner = document.getElementById('dispatched-banner');
        if (banner) banner.classList.add('hidden');
    }

    // SWIGGY AMBULANCE TRACKING MAP ANIMATION
    function startAmbulanceTracking() {
        appState.trackingIsActive = true;
        
        // Hide banner and standard SOS overlay while viewing tracking map
        hideFloatingDispatchBanner();
        sosOverlay.classList.add('hidden');
        document.getElementById('ambulance-tracking-overlay').classList.remove('hidden');

        // Setup Leaflet Map frame
        setTimeout(() => {
            initTrackingMap();
        }, 300);
    }

    function minimizeAmbulanceTracking() {
        // Close overlay and return to dashboard, but keep banner open
        document.getElementById('ambulance-tracking-overlay').classList.add('hidden');
        showFloatingDispatchBanner();
        
        // If they were looking at the active overlay, keep SOS state active
        // But let them browse tabs optionally!
    }

    function initAmbulanceRouteData() {
        // Setup state variables for background driving simulation
        appState.trackingIsActive = true;
        const userLat = appState.location.lat || 0;
        const userLng = appState.location.lng || 0;

        // Generate coordinates array (30 steps offset 1.2km north-east)
        const startLat = userLat + 0.006;
        const startLng = userLng + 0.006;

        appState.trackingRouteCoords = [];
        for (let i = 0; i <= 30; i++) {
            const t = i / 30;
            appState.trackingRouteCoords.push([
                startLat + t * (userLat - startLat),
                startLng + t * (userLng - startLng)
            ]);
        }

        // Start background driving loop
        let step = 0;
        document.getElementById('step-dispatch').className = "timeline-step current";
        document.getElementById('step-arrival').className = "timeline-step";

        if (appState.trackingAnimationInterval) clearInterval(appState.trackingAnimationInterval);

        appState.trackingAnimationInterval = setInterval(() => {
            const coordsLength = appState.trackingRouteCoords.length;
            if (step >= coordsLength) {
                // Arrived
                clearInterval(appState.trackingAnimationInterval);
                document.getElementById('tracking-eta-val').textContent = "Help has Arrived!";
                document.getElementById('tracking-dist-val').textContent = "Paramedic team onsite";
                
                // Update floating banner ETA text too
                document.getElementById('banner-eta-text').textContent = "Help has Arrived!";

                document.getElementById('step-dispatch').className = "timeline-step done";
                document.getElementById('step-arrival').className = "timeline-step done";
                return;
            }

            const currentPos = appState.trackingRouteCoords[step];
            
            // Move marker if map active
            if (trackingAmbulanceMarker) {
                trackingAmbulanceMarker.setLatLng(currentPos);
                if (appState.trackingMap) {
                    appState.trackingMap.fitBounds([currentPos, [userLat, userLng]], { padding: [45, 45] });
                }
            }

            // Calculations
            const stepsRemaining = coordsLength - step;
            const remainingDist = (stepsRemaining * 0.04).toFixed(1);
            const remainingEta = Math.ceil(stepsRemaining * 0.15);

            const etaStr = `Arriving in ${remainingEta} min${remainingEta !== 1 ? 's' : ''}`;
            const distStr = `Ambulance is ${remainingDist} km away`;

            document.getElementById('tracking-eta-val').textContent = etaStr;
            document.getElementById('tracking-dist-val').textContent = distStr;
            
            // Keep floating banner ETA synced
            document.getElementById('banner-eta-text').textContent = `${etaStr} (${remainingDist} km)`;

            step++;
        }, 1800);
    }

    function initTrackingMap() {
        const loading = document.getElementById('tracking-map-loading');
        const userLat = appState.location.lat || 0;
        const userLng = appState.location.lng || 0;

        if (!appState.trackingMap) {
            try {
                appState.trackingMap = L.map('tracking-leaflet-map', { attributionControl: false }).setView([userLat, userLng], 14);
                L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(appState.trackingMap);
            } catch(e) {
                console.error("Tracking Leaflet map error", e);
                return;
            }
        } else {
            appState.trackingMap.setView([userLat, userLng], 14);
            appState.trackingMap.invalidateSize();
        }

        if (loading) loading.classList.add('hidden');

        // Draw User Marker (Red pulsating pin)
        const customIcon = L.divIcon({
            className: 'custom-map-icon',
            html: '<div class="marker-pulse-wrapper"><div class="marker-core"></div><div class="marker-pulse-ring"></div></div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
        });

        if (trackingUserMarker) {
            trackingUserMarker.setLatLng([userLat, userLng]);
        } else {
            trackingUserMarker = L.marker([userLat, userLng], { icon: customIcon }).addTo(appState.trackingMap);
        }

        // Draw Route Line
        if (trackingRouteLine) {
            appState.trackingMap.removeLayer(trackingRouteLine);
        }
        trackingRouteLine = L.polyline(appState.trackingRouteCoords, {
            color: '#10b981',
            dashArray: '5, 10',
            weight: 3
        }).addTo(appState.trackingMap);

        // Draw 3D Isometric Ambulance Marker
        const amb3DIcon = L.divIcon({
            className: 'custom-map-icon',
            html: `
                <div class="ambulance-3d-wrapper">
                    <div class="shadow-3d"></div>
                    <div class="ambulance-3d-box">
                        <div class="siren-3d"></div>
                    </div>
                </div>
            `,
            iconSize: [40, 40],
            iconAnchor: [20, 20]
        });

        const startPos = appState.trackingRouteCoords[0];
        if (trackingAmbulanceMarker) {
            trackingAmbulanceMarker.setLatLng(startPos);
        } else {
            trackingAmbulanceMarker = L.marker(startPos, { icon: amb3DIcon }).addTo(appState.trackingMap);
        }

        // Fit map bounds
        appState.trackingMap.fitBounds([startPos, [userLat, userLng]], { padding: [40, 40] });
    }

    function stopAmbulanceTracking() {
        appState.trackingIsActive = false;
        if (appState.trackingAnimationInterval) {
            clearInterval(appState.trackingAnimationInterval);
            appState.trackingAnimationInterval = null;
        }

        hideFloatingDispatchBanner();
        document.getElementById('ambulance-tracking-overlay').classList.add('hidden');

        // Teardown Leaflet layers
        if (appState.trackingMap) {
            if (trackingRouteLine) appState.trackingMap.removeLayer(trackingRouteLine);
            if (trackingAmbulanceMarker) appState.trackingMap.removeLayer(trackingAmbulanceMarker);
            if (trackingUserMarker) appState.trackingMap.removeLayer(trackingUserMarker);
            
            trackingRouteLine = null;
            trackingAmbulanceMarker = null;
            trackingUserMarker = null;
        }
    }

    function stopSOSAlertBroadcastFromTracking() {
        stopAmbulanceTracking();
        stopSOSAlertBroadcast();
    }

    // Remote Demo Presentation Broadcast Listener
    try {
        const demoChannel = new BroadcastChannel('guardiansos-demo-channel');
        demoChannel.onmessage = (event) => {
            console.log("[Remote Control] Command received:", event.data);
            const cmd = event.data.command;
            if (cmd === 'trigger-sos') {
                if (!appState.sosIsActive) {
                    triggerSOSAlertSequence(true); // skips countdown
                    showToast("Remote trigger: SOS Activated!");
                }
            } else if (cmd === 'trigger-fake-call') {
                triggerFakeCall();
                showToast("Remote trigger: Fake Escort Call!");
            } else if (cmd === 'simulate-dispatch') {
                runLocalDispatchSimulation();
                showToast("Remote trigger: Ambulance Dispatch!");
            } else if (cmd === 'stop-sos') {
                stopSOSAlertBroadcast();
                showToast("Remote trigger: Stopped Alert/Safe!");
            } else if (cmd === 'start-breathing') {
                startBreathingExercise();
                showToast("Remote trigger: Calming Breathing Started!");
            } else if (cmd === 'stop-breathing') {
                stopBreathingExercise();
                showToast("Remote trigger: Calming Breathing Stopped!");
            }
        };
    } catch (e) {
        console.warn("BroadcastChannel remote control setup failed", e);
    }

    // RUN THE ENGINE
    init();
});
