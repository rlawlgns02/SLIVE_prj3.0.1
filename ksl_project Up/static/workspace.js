// KSL 통합 워크스페이스
class KSLWorkspace {
    constructor() {
        // State
        this.currentTab = 'collect';
        this.model = new SignLanguageModel();

        // Data Collection
        this.collectedData = [];
        this.selectedGesture = null;
        this.sessionCount = 0;
        this.isRecording = false;
        this.collectCamera = null;
        this.collectHands = null;
        this.showSkeletonCollect = true;
        this.autoSaveEnabled = false;
        this.collectFPS = 0;
        this.lastFrameTime = Date.now();
        this.targetCount = parseInt(localStorage.getItem('ksl_target_count') || '800');
        this.completedGestures = {};
        this.lastNotificationTime = {};

        // Training
        this.isTraining = false;
        this.trainingModel = null;

        // Translation
        this.translateCamera = null;
        this.translateHands = null;
        this.isTranslating = false;
        this.recognitionHistory = [];
        this.showSkeletonTranslate = true;
        this.translateFPS = 0;
        this.translateCount = 0;
        this.confidenceSum = 0;
        this.selectedModelName = null;
        this.ttsEnabledTranslate = false;
        this.lastRecognized = null;
        this.lastRecognizedTime = 0;

        // Competition mode
        this.isCompetitionMode = false;
        this.competitionModels = [];

        // Conversation Translation
        this.conversationCamera = null;
        this.conversationHands = null;
        this.isConversationMode = false;
        this.recognizedWords = [];
        this.conversationHistory = [];
        this.showSkeletonConversation = true;
        this.conversationFPS = 0;
        this.conversationWordCount = 0;
        this.conversationSentenceCount = 0;
        this.selectedModelNameConversation = null;
        this.autoRecognitionMode = false;
        this.lastConversationRecognized = null;
        this.lastConversationRecognizedTime = 0;
        this.lastConversationUnrecognizedTime = 0;
        this.ttsEnabledConversation = false;

        this.initialize();
    }

    async initialize() {
        console.log('KSL Workspace 초기화 중...');

        // Tab navigation
        this.setupTabNavigation();

        // Load data from server
        await this.loadDataFromServer();

        // Initialize UI
        this.initializeCollectionUI();
        this.initializeTrainingUI();
        this.initializeTranslationUI();
        this.initializeConversationUI();
        this.initializeModelManagementUI();

        console.log('KSL Workspace 초기화 완료!');
    }

    async loadDataFromServer() {
        try {
            const response = await fetch('/api/collector/data');
            const data = await response.json();

            if (data.dataset && Array.isArray(data.dataset)) {
                // Merge server data with local data
                const localData = JSON.parse(localStorage.getItem('ksl_dataset') || '[]');

                // Use server data as the source of truth if it has more data
                if (data.dataset.length >= localData.length) {
                    localStorage.setItem('ksl_dataset', JSON.stringify(data.dataset));
                    console.log(`서버에서 ${data.dataset.length}개의 데이터를 로드했습니다.`);
                } else {
                    console.log(`로컬 데이터 사용 (로컬: ${localData.length}, 서버: ${data.dataset.length})`);
                }
            }
        } catch (error) {
            console.error('서버 데이터 로드 실패:', error);
        }
    }

    setupTabNavigation() {
        const tabBtns = document.querySelectorAll('.tab-btn');
        tabBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.tab;
                this.switchTab(tab);
            });
        });
    }

    // Simple wrapper for Web Speech API TTS
    speakText(text, lang = 'ko-KR', options = {}) {
        try {
            if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.lang = lang;
            utterance.rate = options.rate || 1.0;
            utterance.pitch = options.pitch || 1.0;
            // Cancel queued utterances to avoid overlaps
            window.speechSynthesis.cancel();
            window.speechSynthesis.speak(utterance);
        } catch (e) {
            console.error('TTS playback error:', e);
        }
    }

    updateTTSIndicator(tab, enabled) {
        try {
            const badgeId = tab === 'conversation' ? 'statusBadgeConversation' : 'statusBadge';
            const badgeEl = document.getElementById(badgeId);
            if (!badgeEl) return;

            let indicator = badgeEl.querySelector('.tts-badge');
            if (enabled) {
                if (!indicator) {
                    indicator = document.createElement('span');
                    indicator.className = 'tts-badge';
                    indicator.textContent = '🔊 TTS';
                    indicator.style.marginLeft = '8px';
                    indicator.style.fontSize = '0.8em';
                    indicator.style.opacity = '0.9';
                    badgeEl.appendChild(indicator);
                }
            } else {
                if (indicator) indicator.remove();
            }
        } catch (e) {
            console.warn('Could not update TTS indicator:', e);
        }
    }

    switchTab(tab) {
        // Update tab buttons
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tab);
        });

        // Update tab content
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.toggle('active', content.id === `tab-${tab}`);
        });

        // Update progress flow
        document.getElementById('flowCollect').classList.toggle('active', tab === 'collect');
        document.getElementById('flowTrain').classList.toggle('active', tab === 'train');
        document.getElementById('flowTranslate').classList.toggle('active', tab === 'translate');

        this.currentTab = tab;

        // Stop cameras when switching tabs
        if (tab !== 'collect' && this.collectCamera) {
            this.stopCollectionCamera();
        }
        if (tab !== 'translate' && this.translateCamera) {
            this.stopTranslationCamera();
        }
        if (tab !== 'conversation' && this.conversationCamera) {
            this.stopConversationCamera();
        }

        // Refresh model list when switching to conversation tab
        if (tab === 'conversation') {
            this.loadConversationModelList();
        }
    }

    // ============================================
    // DATA COLLECTION
    // ============================================

    initializeCollectionUI() {
        this.populateGestureGrid();

        // Event listeners
        document.getElementById('startCollectBtn').addEventListener('click', () => this.startCollectionCamera());
        document.getElementById('stopCollectBtn').addEventListener('click', () => this.stopCollectionCamera());
        document.getElementById('recordBtn').addEventListener('click', () => this.toggleRecording());
        document.getElementById('saveDataBtn').addEventListener('click', () => this.saveCollectedData());
        document.getElementById('resetDataBtn').addEventListener('click', () => this.resetCollectedData());

        // Skeleton toggle
        document.getElementById('skeletonToggleCollect').addEventListener('change', (e) => {
            this.showSkeletonCollect = e.target.checked;
        });

        // Auto-save toggle
        document.getElementById('autoSaveToggle').addEventListener('change', (e) => {
            this.autoSaveEnabled = e.target.checked;
        });

        // Search
        document.getElementById('gestureSearch').addEventListener('input', (e) => {
            this.filterGestures(e.target.value);
        });

        // Target edit button
        document.getElementById('editTargetBtn').addEventListener('click', () => this.openTargetModal());
        document.getElementById('cancelTargetBtn').addEventListener('click', () => this.closeTargetModal());
        document.getElementById('confirmTargetBtn').addEventListener('click', () => this.updateTarget());

        // Close modal on outside click
        document.getElementById('targetModal').addEventListener('click', (e) => {
            if (e.target.id === 'targetModal') {
                this.closeTargetModal();
            }
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (this.currentTab === 'collect') {
                // Space: Toggle recording
                if (e.code === 'Space' && !e.target.matches('input, textarea')) {
                    e.preventDefault();
                    if (!document.getElementById('recordBtn').disabled) {
                        this.toggleRecording();
                    }
                }
                // Ctrl+S: Save data
                if (e.ctrlKey && e.key === 's') {
                    e.preventDefault();
                    this.saveCollectedData();
                }
            }
        });

        // Initialize target display
        document.getElementById('targetValue').textContent = this.targetCount;
        document.getElementById('targetInput').value = this.targetCount;

        this.updateCollectionStats();
        this.updateLiveProgress();
    }

    openTargetModal() {
        document.getElementById('targetModal').classList.add('show');
        document.getElementById('targetInput').value = this.targetCount;
        document.getElementById('targetInput').focus();
        document.getElementById('targetInput').select();
    }

    closeTargetModal() {
        document.getElementById('targetModal').classList.remove('show');
    }

    updateTarget() {
        const newTarget = parseInt(document.getElementById('targetInput').value);
        if (newTarget < 100 || newTarget > 5000) {
            alert('목표 개수는 100에서 5000 사이여야 합니다.');
            return;
        }

        this.targetCount = newTarget;
        localStorage.setItem('ksl_target_count', newTarget);
        document.getElementById('targetValue').textContent = newTarget;

        // Update all gesture cards and progress bar
        this.populateGestureGrid();
        this.updateLiveProgress();

        this.closeTargetModal();
    }

    populateGestureGrid() {
        const grid = document.getElementById('gestureGrid');
        const labels = this.model.labels.filter(l => l !== '대기');

        // Load existing data to get counts per gesture
        const dataset = JSON.parse(localStorage.getItem('ksl_dataset') || '[]');
        const countsByGesture = {};
        labels.forEach(label => countsByGesture[label] = 0);
        dataset.forEach(d => {
            if (countsByGesture[d.label] !== undefined) {
                countsByGesture[d.label]++;
            }
        });

        grid.innerHTML = '';

        labels.forEach(label => {
            const count = countsByGesture[label] || 0;
            const percentage = Math.min((count / this.targetCount) * 100, 100);
            const isCompleted = count >= this.targetCount;
            const wasCompleted = this.completedGestures && this.completedGestures[label];

            const card = document.createElement('div');
            let cardClasses = 'gesture-card';
            if (isCompleted) cardClasses += ' completed';
            if (this.selectedGesture === label) cardClasses += ' selected';
            card.className = cardClasses;
            card.dataset.gesture = label;
            card.innerHTML = `
                <div class="gesture-card-header">
                    <span class="gesture-name">${this.getGestureEmoji(label)} ${label}</span>
                    <span class="gesture-count">${count}/${this.targetCount}</span>
                </div>
                <div class="gesture-progress-bar">
                    <div class="gesture-progress-fill" style="width: ${percentage}%"></div>
                </div>
                <div class="gesture-progress-text">${percentage.toFixed(1)}% 완료</div>
            `;
            card.addEventListener('click', () => this.selectGesture(label, card));
            grid.appendChild(card);

            // Show celebration if newly completed
            if (isCompleted && !wasCompleted) {
                this.showCompletionNotification(label);
            }
        });

        // Track completed gestures
        if (!this.completedGestures) {
            this.completedGestures = {};
        }
        labels.forEach(label => {
            const count = countsByGesture[label] || 0;
            this.completedGestures[label] = count >= this.targetCount;
        });

        this.allGestureCards = labels;
    }

    showCompletionNotification(label) {
        // Check if notification was already shown recently
        const now = Date.now();
        const lastShown = this.lastNotificationTime && this.lastNotificationTime[label];
        if (lastShown && now - lastShown < 10000) {
            return; // Don't show again within 10 seconds
        }

        // Create notification element
        const notification = document.createElement('div');
        notification.className = 'completion-notification';
        notification.innerHTML = `
            <div class="notification-icon">🎉</div>
            <div class="notification-content">
                <div class="notification-title">목표 달성!</div>
                <div class="notification-message">"${label}" 동작 ${this.targetCount}개 수집 완료</div>
            </div>
        `;
        document.body.appendChild(notification);

        // Animate in
        setTimeout(() => {
            notification.classList.add('show');
        }, 10);

        // Remove after 4 seconds
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => {
                notification.remove();
            }, 300);
        }, 4000);

        // Track notification time
        if (!this.lastNotificationTime) {
            this.lastNotificationTime = {};
        }
        this.lastNotificationTime[label] = now;
    }

    getGestureEmoji(label) {
        const map = {
            // 기본 제스처
            '안녕하세요': '👋', '감사합니다': '🙏', '좋아요': '👍', '싫어요': '👎',
            '확인': '👌', '평화': '✌️', '사랑해요': '🤟', '하나': '☝️',
            '둘': '✌️', '셋': '🤟', '넷': '🖖', '다섯': '🖐',
            '여섯': '🤙', '일곱': '🖖', '여덟': '🤘', '아홉': '👆',
            '열': '🙌', '주먹': '✊', '가리키기': '☝️', '멈춰': '✋',
            '와': '👈', '가': '👉', '예': '👍', '아니오': '👎',
            '물': '💧', '밥': '🍚', '도와주세요': '🆘', '미안합니다': '🙇',
            '잘가': '👋', '전화': '📱', '락': '🤘',
            // 주어
            '나': '🙋', '너': '👤', '우리': '👥', '그': '🧑', '그녀': '👩', '누구': '❓',
            // 동사
            '먹다': '🍽️', '마시다': '🥤', '자다': '😴', '보다': '👀', '듣다': '👂',
            '말하다': '💬', '걷다': '🚶', '뛰다': '🏃', '앉다': '🪑', '서다': '🧍',
            '읽다': '📖', '쓰다': '✍️',
            // 장소
            '집': '🏠', '학교': '🏫', '회사': '🏢', '병원': '🏥', '공원': '🌳', '식당': '🍴',
            // 명사/목적어
            '책': '📚', '컴퓨터': '💻', '친구': '👫', '가족': '👨‍👩‍👧‍👦',
            '엄마': '👩', '아빠': '👨', '형': '👦', '누나': '👧', '동생': '👶',
            '시간': '⏰', '돈': '💰', '사람': '🧑',
            // 형용사
            '크다': '📏', '작다': '🔍', '많다': '📊', '적다': '📉', '예쁘다': '😍', '아프다': '🤕'
        };
        return map[label] || '✋';
    }

    selectGesture(label, card) {
        document.querySelectorAll('.gesture-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        this.selectedGesture = label;
        document.getElementById('currentGesture').textContent = label;
        this.updateLiveProgress();
    }

    updateLiveProgress() {
        const progressText = document.getElementById('liveProgressText');
        const progressBarFill = document.getElementById('liveProgressBarFill');
        const progressRemaining = document.getElementById('progressRemaining');

        if (!this.selectedGesture) {
            document.getElementById('currentGestureProgress').textContent = '수집 진행률';
            document.getElementById('progressGestureName').textContent = '동작을 선택하세요';
            progressText.textContent = `0 / ${this.targetCount} (0%)`;
            progressText.classList.remove('complete');
            progressBarFill.style.width = '0%';
            progressBarFill.classList.remove('complete');
            progressRemaining.textContent = '-';
            progressRemaining.classList.remove('complete');
            return;
        }

        // Get current count for selected gesture
        const dataset = JSON.parse(localStorage.getItem('ksl_dataset') || '[]');
        const currentCount = dataset.filter(d => d.label === this.selectedGesture).length +
            this.collectedData.filter(d => d.label === this.selectedGesture).length;

        const percentage = Math.min((currentCount / this.targetCount) * 100, 100);
        const remaining = Math.max(this.targetCount - currentCount, 0);
        const isComplete = currentCount >= this.targetCount;

        // Update UI
        document.getElementById('currentGestureProgress').textContent = `"${this.selectedGesture}" 진행률`;
        document.getElementById('progressGestureName').textContent = `${this.getGestureEmoji(this.selectedGesture)} ${this.selectedGesture}`;
        progressText.textContent = `${currentCount} / ${this.targetCount} (${percentage.toFixed(1)}%)`;
        progressBarFill.style.width = `${percentage}%`;

        if (isComplete) {
            progressBarFill.classList.add('complete');
            progressText.classList.add('complete');
            progressRemaining.textContent = '✅ 목표 달성!';
            progressRemaining.classList.add('complete');
        } else {
            progressBarFill.classList.remove('complete');
            progressText.classList.remove('complete');
            progressRemaining.textContent = `${remaining}개 남음`;
            progressRemaining.classList.remove('complete');
        }
    }

    filterGestures(searchTerm) {
        const term = searchTerm.toLowerCase();
        const cards = document.querySelectorAll('.gesture-card');
        cards.forEach(card => {
            const gesture = card.dataset.gesture.toLowerCase();
            card.style.display = gesture.includes(term) ? 'block' : 'none';
        });
    }

    async startCollectionCamera() {
        const video = document.getElementById('videoCollect');
        const canvas = document.getElementById('canvasCollect');
        const ctx = canvas.getContext('2d');

        this.collectHands = new Hands({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });

        this.collectHands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7
        });

        this.collectHands.onResults((results) => {
            // Calculate FPS
            const now = Date.now();
            this.collectFPS = Math.round(1000 / (now - this.lastFrameTime));
            this.lastFrameTime = now;
            document.getElementById('quickFPS').textContent = this.collectFPS;

            // Set canvas size to match video element dimensions
            canvas.width = video.videoWidth || video.clientWidth;
            canvas.height = video.videoHeight || video.clientHeight;

            ctx.save();
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            // Hand detection indicator
            const handBadge = document.getElementById('handDetectionBadge');
            const handText = document.getElementById('handDetectionText');

            if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
                handBadge.classList.add('detected');
                handText.textContent = `${results.multiHandLandmarks.length}개 손 감지됨`;

                // Draw skeleton for each hand if enabled
                if (this.showSkeletonCollect) {
                    results.multiHandLandmarks.forEach(landmarks => {
                        if (typeof drawConnectors !== 'undefined' && typeof HAND_CONNECTIONS !== 'undefined') {
                            drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: '#00FF00', lineWidth: 5 });
                        }
                        if (typeof drawLandmarks !== 'undefined') {
                            drawLandmarks(ctx, landmarks, { color: '#FF0000', lineWidth: 2, radius: 5 });
                        }
                    });
                }

                // Record only the first hand for training
                if (this.isRecording && this.selectedGesture) {
                    const landmarks = results.multiHandLandmarks[0];
                    const normalized = this.model.preprocessLandmarks(landmarks);
                    if (normalized) {
                        this.collectedData.push({
                            label: this.selectedGesture,
                            landmarks: normalized
                        });
                        this.sessionCount++;
                        this.updateCollectionStats();
                        this.updateLiveProgress();

                        // Auto-save every 100 samples
                        if (this.autoSaveEnabled && this.sessionCount % 100 === 0) {
                            this.autoSave();
                        }
                    }
                }
            } else {
                handBadge.classList.remove('detected');
                handText.textContent = '손 감지 대기';
            }
            ctx.restore();
        });

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { width: 1280, height: 720 }
            });
            video.srcObject = stream;

            this.collectCamera = new Camera(video, {
                onFrame: async () => {
                    await this.collectHands.send({ image: video });
                },
                width: 1280,
                height: 720
            });
            await this.collectCamera.start();

            document.getElementById('startCollectBtn').disabled = true;
            document.getElementById('stopCollectBtn').disabled = false;
            document.getElementById('recordBtn').disabled = false;
            document.getElementById('recordingStatus').textContent = '녹화 대기 중...';
        } catch (error) {
            alert('카메라 접근 실패: ' + error.message);
        }
    }

    stopCollectionCamera() {
        if (this.collectCamera) {
            this.collectCamera.stop();
        }
        const video = document.getElementById('videoCollect');
        if (video.srcObject) {
            video.srcObject.getTracks().forEach(track => track.stop());
        }

        this.isRecording = false;
        document.getElementById('startCollectBtn').disabled = false;
        document.getElementById('stopCollectBtn').disabled = true;
        document.getElementById('recordBtn').disabled = true;
        document.getElementById('recordBtn').textContent = '녹화 시작';
        document.getElementById('recordBtn').classList.remove('btn-warning');
        document.getElementById('recordBtn').classList.add('btn-success');
        document.getElementById('recordingStatus').textContent = '카메라 정지됨';
    }

    toggleRecording() {
        if (!this.selectedGesture) {
            alert('먼저 수집할 동작을 선택해주세요!');
            return;
        }

        this.isRecording = !this.isRecording;
        const btn = document.getElementById('recordBtn');
        const indicator = document.getElementById('recordingIndicator');

        if (this.isRecording) {
            this.sessionCount = 0;
            btn.innerHTML = '⏹️ 녹화 중지';
            btn.classList.remove('btn-success');
            btn.classList.add('btn-warning');
            indicator.classList.add('active');
            document.getElementById('gestureSearch').disabled = true;
            document.querySelectorAll('.gesture-card').forEach(c => c.style.pointerEvents = 'none');
            document.getElementById('recordingStatus').textContent = `"${this.selectedGesture}" 녹화 중...`;
        } else {
            btn.innerHTML = '🔴 녹화 시작';
            btn.classList.remove('btn-warning');
            btn.classList.add('btn-success');
            indicator.classList.remove('active');
            document.getElementById('gestureSearch').disabled = false;
            document.querySelectorAll('.gesture-card').forEach(c => c.style.pointerEvents = 'auto');
            document.getElementById('recordingStatus').textContent = '녹화 대기 중...';
        }
    }

    updateCollectionStats() {
        document.getElementById('sessionCount').textContent = this.sessionCount;
        document.getElementById('totalCount').textContent = this.collectedData.length;

        // Update quick stats
        document.getElementById('quickSessionCount').textContent = this.sessionCount;
        const dataset = JSON.parse(localStorage.getItem('ksl_dataset') || '[]');
        document.getElementById('quickTotalCount').textContent = dataset.length + this.collectedData.length;

        const progress = Math.min((this.collectedData.length / 1000) * 100, 100);
        document.getElementById('progressBar').style.width = progress + '%';

        // Update gesture grid every 10 samples to avoid performance issues
        if (this.sessionCount % 10 === 0) {
            this.populateGestureGrid();
        }

        // Update training tab
        this.updateTrainingDataInfo();
    }

    async autoSave() {
        const existingData = JSON.parse(localStorage.getItem('ksl_dataset') || '[]');
        const combined = [...existingData, ...this.collectedData];
        localStorage.setItem('ksl_dataset', JSON.stringify(combined));

        // Save to server
        try {
            await fetch('/api/collector/save', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ dataset: combined })
            });
        } catch (error) {
            console.error('자동 저장 서버 동기화 실패:', error);
        }

        // Show notification
        const notification = document.getElementById('autoSaveNotification');
        notification.classList.add('show');
        setTimeout(() => {
            notification.classList.remove('show');
        }, 2000);

        // Clear collected data after auto-save
        this.collectedData = [];
        this.updateCollectionStats();
        this.populateGestureGrid();
        this.updateLiveProgress();
    }

    async saveCollectedData() {
        if (this.collectedData.length === 0) {
            alert('수집된 데이터가 없습니다.');
            return;
        }

        try {
            // Save to localStorage
            const existingData = JSON.parse(localStorage.getItem('ksl_dataset') || '[]');
            const combined = [...existingData, ...this.collectedData];
            localStorage.setItem('ksl_dataset', JSON.stringify(combined));

            // Save to server
            const response = await fetch('/api/collector/save', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ dataset: combined })
            });

            const result = await response.json();

            if (result.success) {
                alert(`${this.collectedData.length}개의 데이터가 저장되었습니다!\n(로컬 + 서버)`);
                document.getElementById('recordingStatus').textContent = `${this.collectedData.length}개 데이터 저장 완료 (서버 동기화됨)`;
            } else {
                alert(`로컬 저장 성공, 서버 저장 실패: ${result.message}`);
                document.getElementById('recordingStatus').textContent = '로컬 저장만 완료됨 (서버 오류)';
            }

            // Mark collect step as completed
            document.getElementById('flowCollect').classList.add('completed');

            // Clear session data
            this.collectedData = [];
            this.sessionCount = 0;

            // Update UI
            this.updateCollectionStats();
            this.populateGestureGrid();
            this.updateLiveProgress();
            this.updateTrainingDataInfo();

        } catch (error) {
            console.error('저장 오류:', error);
            alert('데이터 저장 중 오류가 발생했습니다: ' + error.message);
        }
    }

    async resetCollectedData() {
        const choice = confirm('전체 데이터를 리셋하시겠습니까?\n\n확인: 전체 삭제\n취소: 특정 동작만 삭제');

        if (choice) {
            // 전체 리셋
            if (confirm('정말로 전체 데이터를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.')) {
                localStorage.removeItem('ksl_dataset');
                this.collectedData = [];
                this.sessionCount = 0;
                this.updateCollectionStats();
                this.populateGestureGrid();
                this.updateLiveProgress();
                this.updateTrainingDataInfo();
                document.getElementById('recordingStatus').textContent = '전체 데이터가 리셋되었습니다.';
            }
        } else {
            // 특정 동작 리셋
            const gesture = prompt('삭제할 동작 이름을 입력하세요 (예: 안녕하세요):');
            if (gesture && gesture.trim()) {
                if (confirm(`"${gesture}" 동작의 데이터를 삭제하시겠습니까?`)) {
                    const dataset = JSON.parse(localStorage.getItem('ksl_dataset') || '[]');
                    const originalCount = dataset.length;
                    const filtered = dataset.filter(item => item.label !== gesture);
                    const removedCount = originalCount - filtered.length;

                    if (removedCount > 0) {
                        localStorage.setItem('ksl_dataset', JSON.stringify(filtered));

                        // 현재 세션 데이터에서도 제거
                        this.collectedData = this.collectedData.filter(item => item.label !== gesture);

                        this.updateCollectionStats();
                        this.populateGestureGrid();
                        this.updateLiveProgress();
                        this.updateTrainingDataInfo();
                        document.getElementById('recordingStatus').textContent =
                            `"${gesture}" 동작의 데이터 ${removedCount}개가 삭제되었습니다.`;
                    } else {
                        alert(`"${gesture}" 동작의 데이터가 없습니다.`);
                    }
                }
            }
        }
    }

    // ============================================
    // MODEL TRAINING
    // ============================================

    initializeTrainingUI() {
        document.getElementById('startTrainBtn').addEventListener('click', () => this.startTraining());
        document.getElementById('stopTrainBtn').addEventListener('click', () => this.stopTraining());

        // Preset selector
        document.getElementById('trainingPreset').addEventListener('change', (e) => {
            this.applyTrainingPreset(e.target.value);
        });

        // Sync sliders with number inputs
        this.setupSliderSync('epochs');
        this.setupSliderSync('batchSize');
        this.setupSliderSync('learningRate');

        document.getElementById('validationSplitSlider').addEventListener('input', (e) => {
            document.getElementById('validationSplitValue').textContent = (e.target.value * 100).toFixed(0) + '%';
        });

        this.updateTrainingDataInfo();
        this.initializeTrainingChart();
    }

    initializeTrainingChart() {
        const ctx = document.getElementById('trainingChart').getContext('2d');
        this.trainingChart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: [],
                datasets: [
                    {
                        label: '학습 정확도',
                        data: [],
                        borderColor: '#4299e1',
                        backgroundColor: 'rgba(66, 153, 225, 0.1)',
                        tension: 0.4,
                        fill: true
                    },
                    {
                        label: '검증 정확도',
                        data: [],
                        borderColor: '#48bb78',
                        backgroundColor: 'rgba(72, 187, 120, 0.1)',
                        tension: 0.4,
                        fill: true
                    },
                    {
                        label: '학습 손실',
                        data: [],
                        borderColor: '#f56565',
                        backgroundColor: 'rgba(245, 101, 101, 0.1)',
                        tension: 0.4,
                        fill: true,
                        yAxisID: 'y1'
                    },
                    {
                        label: '검증 손실',
                        data: [],
                        borderColor: '#ed8936',
                        backgroundColor: 'rgba(237, 137, 54, 0.1)',
                        tension: 0.4,
                        fill: true,
                        yAxisID: 'y1'
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: true,
                interaction: {
                    mode: 'index',
                    intersect: false
                },
                plugins: {
                    legend: {
                        display: true,
                        position: 'top'
                    },
                    tooltip: {
                        enabled: true,
                        mode: 'index',
                        intersect: false
                    }
                },
                scales: {
                    y: {
                        type: 'linear',
                        display: true,
                        position: 'left',
                        title: {
                            display: true,
                            text: '정확도 (%)'
                        },
                        min: 0,
                        max: 100,
                        ticks: {
                            callback: function (value) {
                                return value + '%';
                            }
                        }
                    },
                    y1: {
                        type: 'linear',
                        display: true,
                        position: 'right',
                        title: {
                            display: true,
                            text: '손실'
                        },
                        grid: {
                            drawOnChartArea: false
                        }
                    },
                    x: {
                        title: {
                            display: true,
                            text: 'Epoch'
                        }
                    }
                }
            }
        });
    }

    updateTrainingChart(epoch, trainAcc, valAcc, trainLoss, valLoss) {
        this.trainingChart.data.labels.push(epoch);
        this.trainingChart.data.datasets[0].data.push(trainAcc * 100);
        this.trainingChart.data.datasets[1].data.push(valAcc * 100);
        this.trainingChart.data.datasets[2].data.push(trainLoss);
        this.trainingChart.data.datasets[3].data.push(valLoss);
        this.trainingChart.update('none'); // Update without animation for better performance
    }

    resetTrainingChart() {
        this.trainingChart.data.labels = [];
        this.trainingChart.data.datasets.forEach(dataset => {
            dataset.data = [];
        });
        this.trainingChart.update();
    }

    setupSliderSync(name) {
        const slider = document.getElementById(`${name}Slider`);
        const input = document.getElementById(`${name}Input`);

        if (slider && input) {
            slider.addEventListener('input', (e) => {
                input.value = e.target.value;
                document.getElementById('trainingPreset').value = 'custom';
            });

            input.addEventListener('input', (e) => {
                slider.value = e.target.value;
                document.getElementById('trainingPreset').value = 'custom';
            });
        }
    }

    applyTrainingPreset(preset) {
        const presets = {
            fast: {
                epochs: 20,
                batchSize: 64,
                learningRate: 0.003,
                validationSplit: 0.15
            },
            balanced: {
                epochs: 50,
                batchSize: 32,
                learningRate: 0.001,
                validationSplit: 0.2
            },
            accurate: {
                epochs: 100,
                batchSize: 16,
                learningRate: 0.0005,
                validationSplit: 0.25
            },
            professional: {
                epochs: 150,
                batchSize: 8,
                learningRate: 0.0003,
                validationSplit: 0.25
            }
        };

        if (preset !== 'custom' && presets[preset]) {
            const config = presets[preset];

            // Update epochs
            document.getElementById('epochsInput').value = config.epochs;
            document.getElementById('epochsSlider').value = config.epochs;

            // Update batch size
            document.getElementById('batchSizeInput').value = config.batchSize;
            document.getElementById('batchSizeSlider').value = config.batchSize;

            // Update learning rate
            document.getElementById('learningRateInput').value = config.learningRate;
            document.getElementById('learningRateSlider').value = config.learningRate;

            // Update validation split
            document.getElementById('validationSplitSlider').value = config.validationSplit;
            document.getElementById('validationSplitValue').textContent = (config.validationSplit * 100).toFixed(0) + '%';
        }
    }

    updateTrainingDataInfo() {
        const dataset = JSON.parse(localStorage.getItem('ksl_dataset') || '[]');
        const uniqueGestures = [...new Set(dataset.map(d => d.label))];

        document.getElementById('datasetSize').textContent = dataset.length;
        document.getElementById('gestureTypes').textContent = uniqueGestures.length;

        // 최소 2종류 이상의 제스처가 있어야 학습 가능
        const canTrain = uniqueGestures.length >= 2;
        const isOptimal = dataset.length >= 100 && uniqueGestures.length >= 5;

        if (!canTrain) {
            document.getElementById('trainingReady').textContent = '❌ 최소 2종류 필요';
            document.getElementById('trainingReady').className = 'text-muted';
            document.getElementById('startTrainBtn').disabled = true;
        } else if (isOptimal) {
            document.getElementById('trainingReady').textContent = '✅ 준비됨';
            document.getElementById('trainingReady').className = 'text-success';
            document.getElementById('startTrainBtn').disabled = false;
        } else {
            document.getElementById('trainingReady').textContent = '⚠️ 학습 가능 (권장: 100개 이상)';
            document.getElementById('trainingReady').className = 'text-warning';
            document.getElementById('trainingReady').style.color = '#ecc94b';
            document.getElementById('startTrainBtn').disabled = false;
        }
    }

    async startTraining() {
        const dataset = JSON.parse(localStorage.getItem('ksl_dataset') || '[]');
        const uniqueGestures = [...new Set(dataset.map(d => d.label))];

        // 최소 조건 확인
        if (uniqueGestures.length < 2) {
            alert('학습을 시작하려면 최소 2종류 이상의 제스처가 필요합니다.');
            return;
        }

        // 권장 조건 미달 시 경고
        if (dataset.length < 100) {
            const confirmed = confirm(
                `⚠️ 경고\n\n` +
                `현재 데이터셋: ${dataset.length}개\n` +
                `권장 데이터셋: 100개 이상\n\n` +
                `데이터가 적으면 학습 정확도가 낮을 수 있습니다.\n` +
                `그래도 학습을 진행하시겠습니까?`
            );
            if (!confirmed) return;
        }

        if (uniqueGestures.length < 5) {
            const confirmed = confirm(
                `⚠️ 경고\n\n` +
                `현재 제스처 종류: ${uniqueGestures.length}개\n` +
                `권장 제스처 종류: 5개 이상\n\n` +
                `제스처 종류가 적으면 모델의 범용성이 낮을 수 있습니다.\n` +
                `그래도 학습을 진행하시겠습니까?`
            );
            if (!confirmed) return;
        }

        this.isTraining = true;
        document.getElementById('startTrainBtn').disabled = true;
        document.getElementById('stopTrainBtn').disabled = false;
        document.getElementById('trainingProgress').style.display = 'block';
        document.getElementById('trainingChartSection').style.display = 'block';

        // Reset chart
        this.resetTrainingChart();

        this.addLog('학습 시작...', 'info');

        // Get training parameters
        const epochs = parseInt(document.getElementById('epochsInput').value);
        const batchSize = parseInt(document.getElementById('batchSizeInput').value);
        const learningRate = parseFloat(document.getElementById('learningRateInput').value);
        const validationSplit = parseFloat(document.getElementById('validationSplitSlider').value);

        try {
            // Prepare dataset
            this.addLog('데이터셋 준비 중...', 'info');
            const labelMap = {};
            this.model.labels.forEach((label, idx) => {
                labelMap[label] = idx;
            });

            const validData = dataset.filter(d => labelMap[d.label] !== undefined);
            tf.util.shuffle(validData);

            const inputs = validData.map(d => d.landmarks);
            const labels = validData.map(d => labelMap[d.label]);

            const xs = tf.tensor3d(inputs, [inputs.length, 21, 3]);
            const ys = tf.oneHot(tf.tensor1d(labels, 'int32'), this.model.labels.length);

            this.addLog(`학습 데이터: ${inputs.length}개`, 'success');

            // Create model
            this.addLog('모델 생성 중...', 'info');
            this.trainingModel = await this.model.createModel();

            // Compile with custom learning rate
            this.trainingModel.compile({
                optimizer: tf.train.adam(learningRate),
                loss: 'categoricalCrossentropy',
                metrics: ['accuracy']
            });

            this.addLog('학습 시작!', 'success');

            // Train
            await this.trainingModel.fit(xs, ys, {
                epochs: epochs,
                batchSize: batchSize,
                validationSplit: validationSplit,
                shuffle: true,
                callbacks: {
                    onEpochEnd: (epoch, logs) => {
                        if (!this.isTraining) return;

                        const progress = ((epoch + 1) / epochs) * 100;
                        document.getElementById('epochProgressBar').style.width = progress + '%';
                        document.getElementById('epochText').textContent = `${epoch + 1}/${epochs}`;

                        // TensorFlow.js sometimes uses 'accuracy' instead of 'acc'
                        const trainAcc = logs.acc || logs.accuracy || 0;
                        const valAcc = logs.val_acc || logs.val_accuracy || 0;

                        document.getElementById('trainAccuracy').textContent = (trainAcc * 100).toFixed(2) + '%';
                        document.getElementById('valAccuracy').textContent = (valAcc * 100).toFixed(2) + '%';
                        document.getElementById('trainLoss').textContent = logs.loss.toFixed(4);
                        document.getElementById('valLoss').textContent = logs.val_loss.toFixed(4);

                        // Update real-time chart
                        this.updateTrainingChart(epoch + 1, trainAcc, valAcc, logs.loss, logs.val_loss);

                        this.addLog(`Epoch ${epoch + 1}: 정확도 ${(valAcc * 100).toFixed(2)}%`, 'success');
                    }
                }
            });

            // Save model with custom name
            this.addLog('모델 저장 중...', 'info');

            // Get model name from input or generate timestamp-based name
            let modelName = document.getElementById('modelNameInput').value.trim();
            if (!modelName) {
                const now = new Date();
                modelName = `model_${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
            }

            // Save to server using custom IO handler
            try {
                await this.saveModelToServer(this.trainingModel, modelName);
                this.addLog(`서버에 모델 저장 완료`, 'success');
            } catch (error) {
                this.addLog(`서버 저장 실패: ${error.message}`, 'error');
                throw error;
            }

            // Get final validation accuracy (stored as decimal 0-1)
            const valAccText = document.getElementById('valAccuracy').textContent;
            // Remove % sign and convert to decimal (e.g., "95.5%" -> 95.5)
            const finalAccuracy = parseFloat(valAccText.replace('%', ''));

            // Save metadata to server
            await fetch('/api/models/save', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    name: modelName,
                    info: {
                        timestamp: new Date().toISOString(),
                        accuracy: finalAccuracy,  // Already in 0-100 range
                        gestures: uniqueGestures.length,
                        samples: dataset.length,
                        epochs: epochs,
                        labels: this.model.labels  // Add labels array
                    }
                })
            });

            this.addLog(`✅ 학습 완료! 모델 "${modelName}"이(가) 저장되었습니다.`, 'success');

            // Mark train step as completed
            document.getElementById('flowTrain').classList.add('completed');

            // Reload model list for translation tabs
            await this.loadModelList();
            await this.loadConversationModelList();

            xs.dispose();
            ys.dispose();

        } catch (error) {
            this.addLog('❌ 학습 실패: ' + error.message, 'error');
            console.error(error);
        } finally {
            this.isTraining = false;
            document.getElementById('startTrainBtn').disabled = false;
            document.getElementById('stopTrainBtn').disabled = true;
        }
    }

    stopTraining() {
        // TensorFlow.js doesn't support stopping training mid-way easily
        alert('학습을 중단하려면 페이지를 새로고침하세요.');
    }

    addLog(message, type = 'info') {
        const log = document.getElementById('trainingLog');
        const entry = document.createElement('div');
        entry.className = `log-entry ${type}`;
        entry.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
        log.appendChild(entry);
        log.scrollTop = log.scrollHeight;
    }

    async saveModelToServer(model, modelName) {
        // Custom IOHandler to save model to server
        const saveHandler = {
            save: async (modelArtifacts) => {
                // 1. Save model topology (JSON)
                // Create proper weightsManifest with correct paths and weight specs
                const weightsManifest = [{
                    paths: [`${modelName}.weights.bin`],
                    weights: modelArtifacts.weightSpecs || []
                }];

                const modelJSON = {
                    modelTopology: modelArtifacts.modelTopology,
                    format: modelArtifacts.format,
                    generatedBy: modelArtifacts.generatedBy,
                    convertedBy: modelArtifacts.convertedBy,
                    weightsManifest: weightsManifest
                };

                const topologyResponse = await fetch(`/api/models/upload?model_name=${encodeURIComponent(modelName)}`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(modelJSON)
                });

                if (!topologyResponse.ok) {
                    throw new Error('Failed to upload model topology');
                }

                // 2. Save weights (binary)
                if (modelArtifacts.weightData) {
                    const weightsResponse = await fetch(`/api/models/upload-weights?model_name=${encodeURIComponent(modelName)}`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/octet-stream'
                        },
                        body: modelArtifacts.weightData
                    });

                    if (!weightsResponse.ok) {
                        throw new Error('Failed to upload model weights');
                    }
                }

                return {
                    modelArtifactsInfo: {
                        dateSaved: new Date().toISOString(),
                        modelTopologyType: 'JSON'
                    }
                };
            }
        };

        await model.save(saveHandler);
    }

    // ============================================
    // REAL-TIME TRANSLATION
    // ============================================

    async initializeTranslationUI() {
        document.getElementById('startTranslateBtn').addEventListener('click', () => this.startTranslation());
        document.getElementById('stopTranslateBtn').addEventListener('click', () => this.stopTranslation());
        document.getElementById('clearHistoryBtn').addEventListener('click', () => this.clearHistory());

        // Skeleton toggle
        document.getElementById('skeletonToggleTranslate').addEventListener('change', (e) => {
            this.showSkeletonTranslate = e.target.checked;
        });

        // Model selection
        document.getElementById('modelSelect').addEventListener('change', (e) => {
            this.selectedModelName = e.target.value;
            console.log('선택된 모델:', this.selectedModelName);
        });

        // TTS toggle for translation - use static element added in HTML
        try {
            const ttsToggle = document.getElementById('ttsToggleTranslate');
            if (ttsToggle) {
                if (!('speechSynthesis' in window)) {
                    ttsToggle.disabled = true;
                }

                // Restore saved state
                try {
                    const stored = localStorage.getItem('ksl_tts_translate');
                    if (stored !== null) {
                        ttsToggle.checked = stored === 'true';
                        this.ttsEnabledTranslate = ttsToggle.checked;
                        this.updateTTSIndicator('translate', this.ttsEnabledTranslate);
                    }
                } catch (e) {
                    console.warn('TTS translate localStorage access failed:', e);
                }

                ttsToggle.addEventListener('change', (e) => {
                    this.ttsEnabledTranslate = e.target.checked;
                    try { localStorage.setItem('ksl_tts_translate', String(this.ttsEnabledTranslate)); } catch (e) {}
                    this.updateTTSIndicator('translate', this.ttsEnabledTranslate);
                    console.log('TTS (Translate) enabled:', this.ttsEnabledTranslate);
                });
            }
        } catch (e) {
            console.warn('TTS toggle setup failed:', e);
        }

        // Toggle detail view
        document.getElementById('toggleDetailBtn').addEventListener('click', () => {
            const detailView = document.getElementById('topPredictions');
            const btn = document.getElementById('toggleDetailBtn');

            if (detailView.style.display === 'none') {
                detailView.style.display = 'block';
                btn.textContent = '📊 간단히 보기';
            } else {
                detailView.style.display = 'none';
                btn.textContent = '📊 상세히 보기';
            }
        });

        // Toggle competition mode
        document.getElementById('toggleCompetitionBtn').addEventListener('click', () => {
            const competitionMode = document.getElementById('competitionMode');

            if (competitionMode.style.display === 'none') {
                competitionMode.style.display = 'block';
                this.populateCompetitionModels();
            } else {
                competitionMode.style.display = 'none';
            }
        });

        // Start competition
        document.getElementById('startCompetitionBtn').addEventListener('click', () => {
            this.startCompetition();
        });

        // Load available models
        await this.loadModelList();
    }

    populateCompetitionModels() {
        const container = document.getElementById('competitionModels');
        container.innerHTML = '';

        fetch('/api/models/list')
            .then(res => res.json())
            .then(data => {
                if (data.success && data.models.length > 0) {
                    data.models.forEach(model => {
                        const item = document.createElement('div');
                        item.className = 'model-checkbox-item';
                        item.innerHTML = `
                            <input type="checkbox" id="comp_${model.name}" value="${model.name}">
                            <label class="model-checkbox-label" for="comp_${model.name}">
                                ${model.name} (${model.accuracy.toFixed(1)}%)
                            </label>
                        `;
                        container.appendChild(item);
                    });
                } else {
                    container.innerHTML = '<p class="text-muted">학습된 모델이 없습니다</p>';
                }
            });
    }

    async startCompetition() {
        // Get selected models
        const checkboxes = document.querySelectorAll('#competitionModels input[type="checkbox"]:checked');
        const selectedModels = Array.from(checkboxes).map(cb => cb.value);

        if (selectedModels.length < 2) {
            alert('최소 2개 이상의 모델을 선택해주세요!');
            return;
        }

        // Load all selected models
        this.competitionModels = [];
        const failedModels = [];

        for (const modelName of selectedModels) {
            try {
                console.log(`모델 로딩 시도: ${modelName}`);
                const modelURL = `/trained-model/${modelName}.json`;

                // Check if model file exists first
                const checkResponse = await fetch(modelURL, { method: 'HEAD' });
                if (!checkResponse.ok) {
                    console.error(`모델 파일이 존재하지 않습니다: ${modelName}`);
                    failedModels.push(modelName);
                    continue;
                }

                const model = await tf.loadLayersModel(modelURL);
                this.competitionModels.push({
                    name: modelName,
                    model: model
                });
                console.log(`✅ 모델 로드 성공: ${modelName}`);
            } catch (error) {
                console.error(`❌ 모델 로드 실패: ${modelName}`, error);
                failedModels.push(modelName);
            }
        }

        if (failedModels.length > 0) {
            alert(`다음 모델을 로드하지 못했습니다:\n${failedModels.join(', ')}\n\n먼저 모델 학습을 완료해주세요.`);
        }

        if (this.competitionModels.length < 2) {
            alert('최소 2개 이상의 모델이 필요합니다. 모델 학습을 먼저 진행해주세요.');
            this.isCompetitionMode = false;
            return;
        }

        this.isCompetitionMode = true;
        alert(`✅ ${this.competitionModels.length}개의 모델 경쟁이 시작됩니다!`);
    }

    async loadModelList() {
        try {
            const response = await fetch('/api/models/list');
            const data = await response.json();

            const modelSelect = document.getElementById('modelSelect');
            modelSelect.innerHTML = '';

            if (data.success && data.models.length > 0) {
                data.models.forEach((model, index) => {
                    const option = document.createElement('option');
                    option.value = model.name;
                    const date = new Date(model.timestamp);
                    option.textContent = `${model.name} (정확도: ${model.accuracy.toFixed(1)}%, ${date.toLocaleDateString()})`;

                    modelSelect.appendChild(option);

                    // Select first model by default
                    if (index === 0) {
                        this.selectedModelName = model.name;
                    }
                });

                console.log(`${data.models.length}개의 모델을 찾았습니다.`);
            } else {
                const option = document.createElement('option');
                option.value = '';
                option.textContent = '학습된 모델이 없습니다';
                modelSelect.appendChild(option);
                this.selectedModelName = null;
            }
        } catch (error) {
            console.error('모델 목록 로드 실패:', error);
        }
    }

    async loadModel() {
        try {
            // Load model based on selection
            if (this.selectedModelName) {
                // Load from server
                const modelURL = `/trained-model/${this.selectedModelName}.json`;

                // Check if model exists
                const checkResponse = await fetch(modelURL, { method: 'HEAD' });
                if (!checkResponse.ok) {
                    throw new Error(`모델 파일이 서버에 존재하지 않습니다: ${this.selectedModelName}`);
                }

                console.log(`모델 로딩 중: ${this.selectedModelName}`);
                this.model.model = await tf.loadLayersModel(modelURL);
                this.model.isModelLoaded = true;
                console.log(`✅ 모델 "${this.selectedModelName}" 로드 완료! (서버에서)`);
            } else {
                throw new Error('선택된 모델이 없습니다');
            }
        } catch (error) {
            console.error('⚠️ 서버에서 모델을 로드할 수 없습니다:', error.message);
            this.model.isModelLoaded = false;
            throw error; // Re-throw to handle in calling function
        }
    }

    async startTranslation() {
        // Check if model is selected
        if (!this.selectedModelName) {
            alert('사용할 모델을 선택해주세요. 먼저 모델 학습을 진행해야 합니다.');
            return;
        }

        // Load selected model
        document.getElementById('statusText').textContent = '모델 로딩 중...';
        try {
            await this.loadModel();
        } catch (error) {
            console.error('모델 로드 오류:', error);
            alert('모델을 로드할 수 없습니다. 다른 모델을 선택하거나 새로 학습해주세요.\n\n오류: ' + error.message);
            document.getElementById('statusText').textContent = '대기 중';
            return;
        }

        if (!this.model.isModelLoaded) {
            alert('모델을 로드할 수 없습니다. 다른 모델을 선택하거나 새로 학습해주세요.');
            document.getElementById('statusText').textContent = '대기 중';
            return;
        }

        const video = document.getElementById('videoTranslate');
        const canvas = document.getElementById('canvasTranslate');
        const ctx = canvas.getContext('2d');

        this.translateHands = new Hands({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });

        this.translateHands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7
        });

        this.translateHands.onResults((results) => this.onTranslationResults(results, canvas, ctx));

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { width: 1280, height: 720 }
            });
            video.srcObject = stream;

            this.translateCamera = new Camera(video, {
                onFrame: async () => {
                    await this.translateHands.send({ image: video });
                },
                width: 1280,
                height: 720
            });
            await this.translateCamera.start();

            this.isTranslating = true;
            document.getElementById('startTranslateBtn').disabled = true;
            document.getElementById('stopTranslateBtn').disabled = false;
            document.getElementById('modelSelect').disabled = true;
            document.getElementById('statusText').textContent = '인식 중';
            document.getElementById('statusBadge').querySelector('.status-indicator').style.backgroundColor = '#48bb78';
        } catch (error) {
            alert('카메라 접근 실패: ' + error.message);
            document.getElementById('statusText').textContent = '오류';
        }
    }

    stopTranslationCamera() {
        if (this.translateCamera) {
            this.translateCamera.stop();
        }
        const video = document.getElementById('videoTranslate');
        if (video.srcObject) {
            video.srcObject.getTracks().forEach(track => track.stop());
        }

        this.isTranslating = false;
        document.getElementById('startTranslateBtn').disabled = false;
        document.getElementById('stopTranslateBtn').disabled = true;
        document.getElementById('modelSelect').disabled = false;
        document.getElementById('statusText').textContent = '정지됨';
        document.getElementById('statusBadge').querySelector('.status-indicator').style.backgroundColor = '#f56565';
    }

    stopTranslation() {
        this.stopTranslationCamera();
    }

    async onTranslationResults(results, canvas, ctx) {
        const video = document.getElementById('videoTranslate');

        // Calculate FPS
        const now = Date.now();
        this.translateFPS = Math.round(1000 / (now - this.lastFrameTime));
        this.lastFrameTime = now;
        document.getElementById('translateFPS').textContent = this.translateFPS;

        // Set canvas size to match video element dimensions
        canvas.width = video.videoWidth || video.clientWidth;
        canvas.height = video.videoHeight || video.clientHeight;

        ctx.save();
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Hand detection indicator
        const handBadge = document.getElementById('handDetectionBadgeTranslate');
        const handText = document.getElementById('handDetectionTextTranslate');

        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            handBadge.classList.add('detected');
            handText.textContent = `${results.multiHandLandmarks.length}개 손 감지됨`;

            // Draw skeleton for each hand if enabled
            if (this.showSkeletonTranslate) {
                results.multiHandLandmarks.forEach(landmarks => {
                    if (typeof drawConnectors !== 'undefined' && typeof HAND_CONNECTIONS !== 'undefined') {
                        drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: '#00FF00', lineWidth: 5 });
                    }
                    if (typeof drawLandmarks !== 'undefined') {
                        drawLandmarks(ctx, landmarks, { color: '#FF0000', lineWidth: 2, radius: 5 });
                    }
                });
            }

            // Predict only with the first hand
            if (this.isTranslating) {
                const landmarks = results.multiHandLandmarks[0];

                // Competition mode: predict with multiple models
                if (this.isCompetitionMode && this.competitionModels && this.competitionModels.length > 0) {
                    await this.runCompetition(landmarks);
                }
                // Normal mode: predict with selected model
                else if (this.model.isModelLoaded) {
                    const result = await this.model.predict(landmarks);
                    if (result) {
                        if (result.topProbability > 0.93) {
                            this.displayTranslationResult(result);
                        } else {
                            this.displayUnknownResult();
                        }
                    }
                }
            }
        } else {
            handBadge.classList.remove('detected');
            handText.textContent = '손 감지 대기';
        }
        ctx.restore();
    }

    displayUnknownResult() {
        document.getElementById('resultText').textContent = '학습되지 않은 동작입니다';
        document.getElementById('confidenceValue').textContent = '-';
        document.getElementById('confidenceFill').style.width = '0%';
        document.getElementById('confidenceStatus').textContent = '인식 불가';

        // Clear top predictions
        document.getElementById('topPredictionsList').innerHTML = '<div class="text-muted text-center p-3">인식된 동작이 없습니다</div>';
    }

    displayTranslationResult(result) {
        document.getElementById('resultText').textContent = result.topLabel;
        document.getElementById('confidenceValue').textContent = (result.topProbability * 100).toFixed(1) + '%';
        document.getElementById('confidenceFill').style.width = (result.topProbability * 100) + '%';
        document.getElementById('confidenceStatus').textContent = '인식됨!';

        // Display top 5 predictions
        if (result.predictions && result.predictions.length > 0) {
            this.updateTopPredictions(result.predictions);
        }

        // Update statistics
        this.translateCount++;
        this.confidenceSum += result.topProbability;
        document.getElementById('translateCount').textContent = this.translateCount;
        document.getElementById('translateConfidence').textContent =
            ((this.confidenceSum / this.translateCount) * 100).toFixed(1) + '%';

        // Add to history
        if (!this.lastRecognized || this.lastRecognized !== result.topLabel || Date.now() - this.lastRecognizedTime > 2000) {
            this.addToHistory(result.topLabel, result.topProbability);
            this.lastRecognized = result.topLabel;
            this.lastRecognizedTime = Date.now();
            // Speak recognized label if TTS is enabled
            if (this.ttsEnabledTranslate) {
                this.speakText(result.topLabel, 'ko-KR');
            }
        }
    }

    updateTopPredictions(predictions) {
        const container = document.getElementById('topPredictionsList');
        container.innerHTML = '';

        // Show top 5 predictions
        predictions.slice(0, 5).forEach((pred, index) => {
            const rank = index + 1;
            const percentage = (pred.probability * 100).toFixed(1);

            const item = document.createElement('div');
            item.className = `prediction-item rank-${rank}`;
            // Set custom property for progress bar width
            item.style.setProperty('--percent', `${percentage}%`);

            item.innerHTML = `
                <span class="prediction-rank">${rank}</span>
                <span class="prediction-label">${this.getGestureEmoji(pred.label)} ${pred.label}</span>
                <span class="prediction-confidence">${percentage}%</span>
            `;

            container.appendChild(item);
        });
    }

    addToHistory(label, confidence) {
        const container = document.getElementById('historyContainer');

        // Remove empty message
        const empty = container.querySelector('.history-empty');
        if (empty) {
            empty.remove();
        }

        const item = document.createElement('div');
        item.className = 'history-item';
        item.innerHTML = `
            <div class="history-gesture">${this.getGestureEmoji(label)} ${label}</div>
            <div class="history-meta">
                <span class="history-confidence">🎯 ${(confidence * 100).toFixed(1)}%</span>
                <span class="history-time">🕒 ${new Date().toLocaleTimeString()}</span>
            </div>
        `;

        container.insertBefore(item, container.firstChild);

        // Keep only last 50 items
        while (container.children.length > 50) {
            container.removeChild(container.lastChild);
        }
    }

    clearHistory() {
        const container = document.getElementById('historyContainer');
        container.innerHTML = '<div class="history-empty">아직 인식 기록이 없습니다</div>';
    }

    async runCompetition(landmarks) {
        const resultsContainer = document.getElementById('competitionResults');
        const predictions = [];

        // Get predictions from all competition models
        for (const modelObj of this.competitionModels) {
            try {
                // Preprocess landmarks
                const normalized = this.model.preprocessLandmarks(landmarks);
                if (!normalized) continue;

                // Predict
                const inputTensor = tf.tensor3d([normalized], [1, 21, 3]);
                const predictionTensor = await modelObj.model.predict(inputTensor);
                const predictionData = await predictionTensor.data();

                // Clean up tensors
                inputTensor.dispose();
                predictionTensor.dispose();

                // Get top prediction
                const maxIndex = Array.from(predictionData).indexOf(Math.max(...predictionData));
                const maxProb = predictionData[maxIndex];

                predictions.push({
                    modelName: modelObj.name,
                    label: this.model.labels[maxIndex],
                    probability: maxProb
                });
            } catch (error) {
                console.error(`경쟁 예측 오류 (${modelObj.name}):`, error);
            }
        }

        // Sort by probability (highest first)
        predictions.sort((a, b) => b.probability - a.probability);

        // Display results
        resultsContainer.innerHTML = '';

        predictions.forEach((pred, index) => {
            const isWinner = index === 0;
            const item = document.createElement('div');
            item.className = `competition-result-item ${isWinner ? 'winner' : ''}`;
            item.innerHTML = `
                <span class="competition-model-name">${pred.modelName}</span>
                <span class="competition-prediction">${this.getGestureEmoji(pred.label)} ${pred.label}</span>
                <span class="competition-confidence">${(pred.probability * 100).toFixed(1)}%</span>
                ${isWinner ? '<span class="competition-winner-badge">🏆</span>' : ''}
            `;
            resultsContainer.appendChild(item);
        });
    }

    // ============================================
    // MODEL MANAGEMENT
    // ============================================

    initializeModelManagementUI() {
        // Load models when switching to management tab
        document.querySelectorAll('.tab-btn').forEach(btn => {
            if (btn.dataset.tab === 'manage') {
                btn.addEventListener('click', () => {
                    this.loadModelManagementList();
                });
            }
        });

        // Sort controls
        const sortSelect = document.getElementById('modelSortBy');
        const sortOrderBtn = document.getElementById('modelSortOrder');

        if (sortSelect) {
            sortSelect.addEventListener('change', () => this.loadModelManagementList());
        }

        if (sortOrderBtn) {
            sortOrderBtn.addEventListener('click', () => {
                const currentOrder = sortOrderBtn.dataset.order || 'desc';
                const newOrder = currentOrder === 'desc' ? 'asc' : 'desc';
                sortOrderBtn.dataset.order = newOrder;
                sortOrderBtn.textContent = newOrder === 'desc' ? '⬇️' : '⬆️';
                this.loadModelManagementList();
            });
        }

        // Event delegation for model management buttons
        const container = document.getElementById('modelManagementList');
        if (container) {
            container.addEventListener('click', (e) => {
                const target = e.target;

                // View gestures button
                if (target.classList.contains('btn-view-gestures') || target.closest('.btn-view-gestures')) {
                    const btn = target.closest('.btn-view-gestures') || target;
                    const modelName = btn.dataset.modelName;
                    if (modelName) {
                        this.openGestureViewer(modelName);
                    }
                }

                // Rename button
                if (target.classList.contains('btn-rename') || target.closest('.btn-rename')) {
                    const btn = target.closest('.btn-rename') || target;
                    const modelName = btn.dataset.modelName;
                    if (modelName) {
                        this.renameModel(modelName);
                    }
                }

                // Delete button
                if (target.classList.contains('btn-delete') || target.closest('.btn-delete')) {
                    const btn = target.closest('.btn-delete') || target;
                    const modelName = btn.dataset.modelName;
                    if (modelName) {
                        this.deleteModel(modelName);
                    }
                }
            });
        }

        // Gesture viewer modal close handlers
        const closeGestureViewerBtn = document.getElementById('closeGestureViewerBtn');
        const gestureViewerBackdrop = document.getElementById('gestureViewerBackdrop');

        if (closeGestureViewerBtn) {
            closeGestureViewerBtn.addEventListener('click', () => this.closeGestureViewer());
        }

        if (gestureViewerBackdrop) {
            gestureViewerBackdrop.addEventListener('click', () => this.closeGestureViewer());
        }
    }

    async loadModelManagementList() {
        try {
            const response = await fetch('/api/models/list');
            const data = await response.json();

            const container = document.getElementById('modelManagementList');
            container.innerHTML = '';

            if (data.success && data.models.length > 0) {
                let models = [...data.models];

                // Sorting logic
                const sortBy = document.getElementById('modelSortBy')?.value || 'date';
                const sortOrder = document.getElementById('modelSortOrder')?.dataset.order || 'desc';
                const multiplier = sortOrder === 'desc' ? -1 : 1;

                models.sort((a, b) => {
                    let valA, valB;
                    switch (sortBy) {
                        case 'accuracy':
                            valA = a.accuracy;
                            valB = b.accuracy;
                            break;
                        case 'samples':
                            valA = a.samples;
                            valB = b.samples;
                            break;
                        case 'gestures':
                            valA = parseInt(a.gestures);
                            valB = parseInt(b.gestures);
                            break;
                        case 'name':
                            valA = a.name.toLowerCase();
                            valB = b.name.toLowerCase();
                            break;
                        case 'date':
                        default:
                            valA = new Date(a.timestamp).getTime();
                            valB = new Date(b.timestamp).getTime();
                            break;
                    }

                    if (valA < valB) return -1 * multiplier;
                    if (valA > valB) return 1 * multiplier;
                    return 0;
                });

                models.forEach(model => {
                    const date = new Date(model.timestamp);
                    const item = document.createElement('div');
                    item.className = 'model-card';
                    item.innerHTML = `
                        <div class="model-card-header">
                            <div>
                                <div class="model-name">${model.name}</div>
                                <div class="model-date">${date.toLocaleDateString()} ${date.toLocaleTimeString()}</div>
                            </div>
                            <div class="model-accuracy-badge">
                                ${model.accuracy.toFixed(1)}%
                            </div>
                        </div>
                        <div class="model-stats-row">
                            <span class="model-stat-label">제스처</span>
                            <span class="model-stat-value">${model.gestures}개</span>
                        </div>
                        <div class="model-stats-row">
                            <span class="model-stat-label">샘플 수</span>
                            <span class="model-stat-value">${model.samples}</span>
                        </div>
                        <div class="model-stats-row">
                            <span class="model-stat-label">Epochs</span>
                            <span class="model-stat-value">${model.epochs}</span>
                        </div>
                        <div class="model-actions">
                            <button class="btn-icon-small btn-view-gestures" data-model-name="${model.name}" title="제스처 보기" style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);">
                                👁️
                            </button>
                            <button class="btn-icon-small btn-rename" data-model-name="${model.name}" title="이름 변경">
                                ✏️
                            </button>
                            <button class="btn-icon-small btn-delete" data-model-name="${model.name}" title="삭제">
                                🗑️
                            </button>
                        </div>
                    `;
                    container.appendChild(item);
                });

                // Update statistics
                const accuracies = data.models.map(m => m.accuracy);
                const bestAccuracy = Math.max(...accuracies);
                const avgAccuracy = accuracies.reduce((a, b) => a + b, 0) / accuracies.length;

                document.getElementById('totalModelsCount').textContent = data.models.length;
                document.getElementById('bestModelAccuracy').textContent = bestAccuracy.toFixed(1) + '%';
                document.getElementById('averageAccuracy').textContent = avgAccuracy.toFixed(1) + '%';

            } else {
                container.innerHTML = '<p class="text-muted" style="text-align: center; padding: 40px; grid-column: 1/-1;">저장된 모델이 없습니다. 먼저 모델을 학습해주세요.</p>';

                document.getElementById('totalModelsCount').textContent = '0';
                document.getElementById('bestModelAccuracy').textContent = '0%';
                document.getElementById('averageAccuracy').textContent = '0%';
            }
        } catch (error) {
            console.error('모델 목록 로드 실패:', error);
            const container = document.getElementById('modelManagementList');
            container.innerHTML = '<p class="text-muted" style="color: #f56565; grid-column: 1/-1;">모델 목록을 불러오는데 실패했습니다.</p>';
        }
    }

    async renameModel(oldName) {
        const newName = prompt(`모델 이름을 변경합니다.\n새로운 이름을 입력하세요:`, oldName);

        if (!newName || newName === oldName) {
            return;
        }

        try {
            const response = await fetch('/api/models/rename', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    old_name: oldName,
                    new_name: newName
                })
            });

            const result = await response.json();

            if (result.success) {
                alert(result.message);
                await this.loadModelManagementList();
                await this.loadModelList(); // Refresh translation tab model list
            } else {
                alert('이름 변경 실패: ' + result.message);
            }
        } catch (error) {
            console.error('이름 변경 오류:', error);
            alert('이름 변경 중 오류가 발생했습니다.');
        }
    }

    async deleteModel(modelName) {
        if (!confirm(`정말로 "${modelName}" 모델을 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`)) {
            return;
        }

        try {
            const response = await fetch(`/api/models/delete/${encodeURIComponent(modelName)}`, {
                method: 'DELETE'
            });

            const result = await response.json();

            if (result.success) {
                alert(result.message);
                await this.loadModelManagementList();
                await this.loadModelList(); // Refresh translation tab model list
            } else {
                alert('삭제 실패: ' + result.message);
            }
        } catch (error) {
            console.error('삭제 오류:', error);
            alert('삭제 중 오류가 발생했습니다.');
        }
    }

    // ============================================
    // CONVERSATION TRANSLATION
    // ============================================

    async initializeConversationUI() {
        // Event listeners
        document.getElementById('startConversationBtn').addEventListener('click', () => this.startConversation());
        document.getElementById('stopConversationBtn').addEventListener('click', () => this.stopConversation());
        document.getElementById('clearSentenceBtn').addEventListener('click', () => this.clearSentence());
        document.getElementById('clearWordsBtn').addEventListener('click', () => this.clearWords());
        document.getElementById('clearConversationHistoryBtn').addEventListener('click', () => this.clearConversationHistory());
        document.getElementById('generateSentenceBtn').addEventListener('click', () => this.generateSentence());
        document.getElementById('undoWordBtn').addEventListener('click', () => this.undoWord());

        // Skeleton toggle
        document.getElementById('skeletonToggleConversation').addEventListener('change', (e) => {
            this.showSkeletonConversation = e.target.checked;
        });

        // Auto recognition toggle
        document.getElementById('autoRecognitionToggle').addEventListener('change', (e) => {
            this.autoRecognitionMode = e.target.checked;
        });

        // Model selection
        document.getElementById('modelSelectConversation').addEventListener('change', (e) => {
            this.selectedModelNameConversation = e.target.value;
            console.log('선택된 모델 (대화):', this.selectedModelNameConversation);
        });

        // TTS toggle for conversation - use static element in HTML
        try {
            const ttsToggle = document.getElementById('ttsToggleConversation');
            if (ttsToggle) {
                if (!('speechSynthesis' in window)) {
                    ttsToggle.disabled = true;
                }

                // Restore saved state
                try {
                    const stored = localStorage.getItem('ksl_tts_conversation');
                    if (stored !== null) {
                        ttsToggle.checked = stored === 'true';
                        this.ttsEnabledConversation = ttsToggle.checked;
                        this.updateTTSIndicator('conversation', this.ttsEnabledConversation);
                    }
                } catch (e) {
                    console.warn('TTS conversation localStorage access failed:', e);
                }

                ttsToggle.addEventListener('change', (e) => {
                    this.ttsEnabledConversation = e.target.checked;
                    try { localStorage.setItem('ksl_tts_conversation', String(this.ttsEnabledConversation)); } catch (e) {}
                    this.updateTTSIndicator('conversation', this.ttsEnabledConversation);
                    console.log('TTS (Conversation) enabled:', this.ttsEnabledConversation);
                });
            }
        } catch (e) {
            console.warn('TTS toggle (conversation) setup failed:', e);
        }

        // Load available models
        await this.loadConversationModelList();
    }

    async loadConversationModelList() {
        try {
            const response = await fetch('/api/models/list');
            const data = await response.json();

            const modelSelect = document.getElementById('modelSelectConversation');
            modelSelect.innerHTML = '';

            if (data.success && data.models.length > 0) {
                data.models.forEach((model, index) => {
                    const option = document.createElement('option');
                    option.value = model.name;
                    const date = new Date(model.timestamp);
                    option.textContent = `${model.name} (정확도: ${model.accuracy.toFixed(1)}%, ${date.toLocaleDateString()})`;

                    modelSelect.appendChild(option);

                    // Select first model by default
                    if (index === 0) {
                        this.selectedModelNameConversation = model.name;
                    }
                });

                console.log(`${data.models.length}개의 모델을 찾았습니다 (대화).`);
            } else {
                const option = document.createElement('option');
                option.value = '';
                option.textContent = '학습된 모델이 없습니다';
                modelSelect.appendChild(option);
                this.selectedModelNameConversation = null;
            }
        } catch (error) {
            console.error('모델 목록 로드 실패 (대화):', error);
        }
    }

    async loadConversationModel() {
        try {
            if (this.selectedModelNameConversation) {
                const modelURL = `/trained-model/${this.selectedModelNameConversation}.json`;

                const checkResponse = await fetch(modelURL, { method: 'HEAD' });
                if (!checkResponse.ok) {
                    throw new Error(`모델 파일이 서버에 존재하지 않습니다: ${this.selectedModelNameConversation}`);
                }

                console.log(`모델 로딩 중 (대화): ${this.selectedModelNameConversation}`);
                this.model.model = await tf.loadLayersModel(modelURL);
                this.model.isModelLoaded = true;
                console.log(`✅ 모델 "${this.selectedModelNameConversation}" 로드 완료! (대화)`);
            } else {
                throw new Error('선택된 모델이 없습니다');
            }
        } catch (error) {
            console.error('⚠️ 서버에서 모델을 로드할 수 없습니다 (대화):', error.message);
            this.model.isModelLoaded = false;
            throw error;
        }
    }

    async startConversation() {
        if (!this.selectedModelNameConversation) {
            alert('사용할 모델을 선택해주세요. 먼저 모델 학습을 진행해야 합니다.');
            return;
        }

        // Load selected model
        document.getElementById('statusTextConversation').textContent = '모델 로딩 중...';
        try {
            await this.loadConversationModel();
        } catch (error) {
            console.error('모델 로드 오류:', error);
            alert('모델을 로드할 수 없습니다. 다른 모델을 선택하거나 새로 학습해주세요.\n\n오류: ' + error.message);
            document.getElementById('statusTextConversation').textContent = '대기 중';
            return;
        }

        if (!this.model.isModelLoaded) {
            alert('모델을 로드할 수 없습니다. 다른 모델을 선택하거나 새로 학습해주세요.');
            document.getElementById('statusTextConversation').textContent = '대기 중';
            return;
        }

        const video = document.getElementById('videoConversation');
        const canvas = document.getElementById('canvasConversation');
        const ctx = canvas.getContext('2d');

        this.conversationHands = new Hands({
            locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });

        this.conversationHands.setOptions({
            maxNumHands: 2,
            modelComplexity: 1,
            minDetectionConfidence: 0.7,
            minTrackingConfidence: 0.7
        });

        this.conversationHands.onResults((results) => this.onConversationResults(results, canvas, ctx));

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { width: 1280, height: 720 }
            });
            video.srcObject = stream;

            this.conversationCamera = new Camera(video, {
                onFrame: async () => {
                    await this.conversationHands.send({ image: video });
                },
                width: 1280,
                height: 720
            });
            await this.conversationCamera.start();

            this.isConversationMode = true;
            document.getElementById('startConversationBtn').disabled = true;
            document.getElementById('stopConversationBtn').disabled = false;
            document.getElementById('modelSelectConversation').disabled = true;
            document.getElementById('statusTextConversation').textContent = '인식 중';
            document.getElementById('statusBadgeConversation').querySelector('.status-indicator').style.backgroundColor = '#48bb78';
        } catch (error) {
            alert('카메라 접근 실패: ' + error.message);
            document.getElementById('statusTextConversation').textContent = '오류';
        }
    }

    stopConversationCamera() {
        if (this.conversationCamera) {
            this.conversationCamera.stop();
        }
        const video = document.getElementById('videoConversation');
        if (video.srcObject) {
            video.srcObject.getTracks().forEach(track => track.stop());
        }

        this.isConversationMode = false;
        document.getElementById('startConversationBtn').disabled = false;
        document.getElementById('stopConversationBtn').disabled = true;
        document.getElementById('modelSelectConversation').disabled = false;
        document.getElementById('statusTextConversation').textContent = '정지됨';
        document.getElementById('statusBadgeConversation').querySelector('.status-indicator').style.backgroundColor = '#f56565';
    }

    stopConversation() {
        this.stopConversationCamera();
    }

    async onConversationResults(results, canvas, ctx) {
        const video = document.getElementById('videoConversation');

        // Calculate FPS
        const now = Date.now();
        this.conversationFPS = Math.round(1000 / (now - this.lastFrameTime));
        this.lastFrameTime = now;
        document.getElementById('conversationFPS').textContent = this.conversationFPS;

        // Set canvas size to match video element dimensions
        canvas.width = video.videoWidth || video.clientWidth;
        canvas.height = video.videoHeight || video.clientHeight;

        ctx.save();
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Hand detection indicator
        const handBadge = document.getElementById('handDetectionBadgeConversation');
        const handText = document.getElementById('handDetectionTextConversation');

        if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
            handBadge.classList.add('detected');
            handText.textContent = `${results.multiHandLandmarks.length}개 손 감지됨`;

            // Draw skeleton for each hand if enabled
            if (this.showSkeletonConversation) {
                results.multiHandLandmarks.forEach(landmarks => {
                    if (typeof drawConnectors !== 'undefined' && typeof HAND_CONNECTIONS !== 'undefined') {
                        drawConnectors(ctx, landmarks, HAND_CONNECTIONS, { color: '#00FF00', lineWidth: 5 });
                    }
                    if (typeof drawLandmarks !== 'undefined') {
                        drawLandmarks(ctx, landmarks, { color: '#FF0000', lineWidth: 2, radius: 5 });
                    }
                });
            }

            // Predict only with the first hand
                if (this.isConversationMode && this.model.isModelLoaded) {
                const landmarks = results.multiHandLandmarks[0];
                const result = await this.model.predict(landmarks);

                // 동일한 기준을 사용: 실시간 번역 탭과 마찬가지로 93% 이상의 신뢰도만 인식
                if (result && result.topProbability > 0.93) {
                    // Add word to buffer
                    if (!this.lastConversationRecognized ||
                        this.lastConversationRecognized !== result.topLabel ||
                        Date.now() - this.lastConversationRecognizedTime > 2000) {

                        this.addWord(result.topLabel, result.topProbability);
                        this.lastConversationRecognized = result.topLabel;
                        this.lastConversationRecognizedTime = Date.now();

                        // Auto generate sentence if enabled
                        if (this.autoRecognitionMode && this.recognizedWords.length >= 3) {
                            setTimeout(() => {
                                if (this.recognizedWords.length >= 3) {
                                    this.generateSentence();
                                }
                            }, 3000);
                        }
                    }
                } else {
                    // 낮은 신뢰도(미학습 동작)는 무시하고, UI에 잠깐 알림을 표시
                    const nowReject = Date.now();
                    if (!this.lastConversationUnrecognizedTime || nowReject - this.lastConversationUnrecognizedTime > 1500) {
                        this.lastConversationUnrecognizedTime = nowReject;
                        const statusTextEl = document.getElementById('statusTextConversation');
                        if (statusTextEl) {
                            const prevText = statusTextEl.textContent;
                            statusTextEl.textContent = '학습되지 않은 동작입니다';
                            // 잠시 후 원상복구 (통상 '인식 중')
                            setTimeout(() => {
                                // 페이지가 변경되었거나 상태가 바뀌었을 수 있으므로 간단히 복원
                                if (statusTextEl.textContent === '학습되지 않은 동작입니다') {
                                    statusTextEl.textContent = '인식 중';
                                }
                            }, 1200);
                        }
                    }
                }
            }
        } else {
            handBadge.classList.remove('detected');
            handText.textContent = '손 감지 대기';
        }
        ctx.restore();
    }

    addWord(word, confidence) {
        this.recognizedWords.push({ word, confidence });
        this.conversationWordCount++;
        document.getElementById('conversationWordCount').textContent = this.conversationWordCount;

        // Update word buffer display
        this.updateWordBuffer();

        // Enable buttons
        document.getElementById('generateSentenceBtn').disabled = false;
        document.getElementById('undoWordBtn').disabled = false;

        // Speak recognized word in conversation mode if TTS enabled
        try {
            if (this.ttsEnabledConversation && confidence && confidence > 0) {
                this.speakText(word, 'ko-KR');
            }
        } catch (e) {
            console.error('TTS speak failed (conversation addWord):', e);
        }

        // 자동 완성: 만약 방금 인식한 단어가 동사(서술어)라면 자동으로 문장을 생성
        // 단, 문장 자동 생성을 너무 잦게 발생시키지 않도록 적절한 조건을 둠
        try {
            if (this.isActionWord(word)) {
                // 이전에 비동사(주어/목적어 등)가 있거나 자동 인식 모드가 켜져있거나
                // 버퍼에 단어가 2개 이상인 경우 자동 완성 트리거
                const prevNonActionExists = this.recognizedWords.slice(0, -1).some(w => !this.isActionWord(w.word));
                if (prevNonActionExists || this.autoRecognitionMode || this.recognizedWords.length >= 2) {
                    // 중복 호출을 방지하기 위해 짧은 지연을 주고 버퍼가 여전히 남아있을 때만 생성
                    setTimeout(() => {
                        if (this.recognizedWords.length > 0) {
                            this.generateSentence();
                        }
                    }, 500);
                }
            }
        } catch (e) {
            console.error('자동 완성 처리 중 오류:', e);
        }
    }

    updateWordBuffer() {
        const container = document.getElementById('wordBuffer');

        if (this.recognizedWords.length === 0) {
            container.innerHTML = '<div class="empty-state">단어를 인식하면 여기에 표시됩니다.</div>';
            return;
        }

        container.innerHTML = '';
        this.recognizedWords.forEach((item, index) => {
            const wordItem = document.createElement('div');
            wordItem.className = 'prediction-item rank-1';
            wordItem.innerHTML = `
                <span class="prediction-rank">${index + 1}</span>
                <span class="prediction-label">${this.getGestureEmoji(item.word)} ${item.word}</span>
                <span class="prediction-confidence">${(item.confidence * 100).toFixed(1)}%</span>
            `;
            container.appendChild(wordItem);
        });
    }

    clearWords() {
        this.recognizedWords = [];
        this.updateWordBuffer();
        document.getElementById('generateSentenceBtn').disabled = true;
        document.getElementById('undoWordBtn').disabled = true;
    }

    undoWord() {
        if (this.recognizedWords.length > 0) {
            this.recognizedWords.pop();
            this.conversationWordCount = Math.max(0, this.conversationWordCount - 1);
            document.getElementById('conversationWordCount').textContent = this.conversationWordCount;
            this.updateWordBuffer();

            if (this.recognizedWords.length === 0) {
                document.getElementById('generateSentenceBtn').disabled = true;
                document.getElementById('undoWordBtn').disabled = true;
            }
        }
    }

    generateSentence() {
        if (this.recognizedWords.length === 0) {
            alert('인식된 단어가 없습니다.');
            return;
        }

        // Extract words from buffer
        const words = this.recognizedWords.map(item => item.word);

        // Generate sentence with particles
        const sentence = this.addParticlesToWords(words);

        // Display sentence
        document.getElementById('sentenceText').textContent = sentence;

        // Add to history
        this.conversationHistory.push({
            sentence: sentence,
            words: [...words],
            timestamp: new Date()
        });
        this.conversationSentenceCount++;
        document.getElementById('conversationSentenceCount').textContent = this.conversationSentenceCount;

        // Update history display
        this.updateConversationHistory();

        // Speak sentence if TTS enabled for conversation
        try {
            if (this.ttsEnabledConversation) {
                this.speakText(sentence, 'ko-KR');
            }
        } catch (e) {
            console.error('TTS speak failed (conversation sentence):', e);
        }

        // Clear word buffer
        this.clearWords();
    }

    addParticlesToWords(words) {
        if (words.length === 0) return '';
        if (words.length === 1) return words[0];

        // 한국어 조사 추가 로직
        const sentence = [];

        for (let i = 0; i < words.length; i++) {
            const word = words[i];
            const nextWord = words[i + 1];

            // 마지막 글자의 받침 확인
            const lastChar = word[word.length - 1];
            const hasJongseong = (lastChar.charCodeAt(0) - 0xAC00) % 28 !== 0;

            // 조사 추가 규칙
            if (i === 0) {
                // 첫 번째 단어 - 주어
                if (this.isSubjectWord(word)) {
                    // '나'는 '내가'로, '저'는 '제가'로 변환하여 자연스럽게 처리
                    if (word === '나') {
                        sentence.push('내가');
                    } else if (word === '저') {
                        sentence.push('제가');
                    } else {
                        sentence.push(word + (hasJongseong ? '이' : '가'));
                    }
                } else {
                    sentence.push(word + (hasJongseong ? '은' : '는'));
                }
            } else if (i === words.length - 1) {
                // 마지막 단어 - 서술어
                if (this.isActionWord(word)) {
                    // 동사면 현재 평서형으로 활용
                    sentence.push(this.conjugatePresentPlain(word));
                } else if (this.isAdjective(word)) {
                    sentence.push(word);
                } else {
                    sentence.push(word + '입니다');
                }
            } else {
                // 중간 단어 - 목적어나 보어
                if (this.isObjectWord(word) || this.isNounWord(word)) {
                    sentence.push(word + (hasJongseong ? '을' : '를'));
                } else if (this.isLocationWord(word)) {
                    sentence.push(word + (hasJongseong ? '에서' : '에'));
                } else {
                    sentence.push(word);
                }
            }
        }

        return sentence.join(' ');
    }

    isSubjectWord(word) {
        const subjects = ['나', '너', '우리', '저', '그', '그녀', '누구', '엄마', '아빠', '형', '누나', '동생', '친구', '가족', '사람'];
        return subjects.includes(word);
    }

    // 한글 마지막 글자 받침 존재 여부 (종성) 판단
    hasJongsung(s) {
        if (!s || s.length === 0) return false;
        const ch = s[s.length - 1];
        const code = ch.charCodeAt(0);
        if (code >= 0xAC00 && code <= 0xD7A3) {
            const jong = (code - 0xAC00) % 28;
            return jong !== 0;
        }
        return false;
    }

    // 마지막 음절에 'ㄴ' 종성 추가 (가능한 경우)
    addJongNToLast(s) {
        if (!s || s.length === 0) return s;
        const ch = s[s.length - 1];
        const code = ch.charCodeAt(0);
        if (code >= 0xAC00 && code <= 0xD7A3) {
            const base = code - 0xAC00;
            const initial = Math.floor(base / 588);
            const medial = Math.floor((base % 588) / 28);
            const newCode = 0xAC00 + initial * 588 + medial * 28 + 4; // 4 == ㄴ
            return s.slice(0, -1) + String.fromCharCode(newCode);
        }
        return s + 'ㄴ';
    }

    // 동사 현재 평서형 활용: '먹다'->'먹는다', '가다'->'간다', '오다'->'온다'
    conjugatePresentPlain(word) {
        if (!word || !word.endsWith('다')) return word;
        const stem = word.slice(0, -1);
        if (this.hasJongsung(stem)) {
            return stem + '는다';
        } else {
            const stem2 = this.addJongNToLast(stem);
            return stem2 + '다';
        }
    }

    isActionWord(word) {
        const actions = [
            '먹다', '마시다', '자다', '보다', '듣다', '말하다', '걷다', '뛰다', '앉다', '서다', '읽다', '쓰다',
            '가다', '오다', '하다', '도와주세요', '와', '멈춰'
        ];
        // 동사의 어간 부분만 체크 (예: '먹다' -> '먹')
        return actions.some(action => {
            const stem = action.endsWith('다') ? action.slice(0, -1) : action;
            return word.includes(stem);
        });
    }

    isAdjective(word) {
        const adjectives = ['좋다', '싫다', '크다', '작다', '많다', '적다', '예쁘다', '아프다'];
        // 형용사의 어간 부분만 체크
        return adjectives.some(adj => {
            const stem = adj.endsWith('다') ? adj.slice(0, -1) : adj;
            return word.includes(stem);
        });
    }

    isObjectWord(word) {
        const objects = ['밥', '물', '책', '전화', '컴퓨터', '시간', '돈'];
        return objects.includes(word);
    }

    isNounWord(word) {
        // 명사 판별 - 기본적으로 대부분의 단어는 명사로 취급
        return !this.isActionWord(word) && !this.isAdjective(word);
    }

    isLocationWord(word) {
        const locations = ['집', '학교', '회사', '병원', '공원', '식당'];
        return locations.includes(word);
    }

    clearSentence() {
        document.getElementById('sentenceText').textContent = '대기 중...';
    }

    updateConversationHistory() {
        const container = document.getElementById('conversationHistoryContainer');

        // Remove empty message
        const empty = container.querySelector('.history-empty');
        if (empty) {
            empty.remove();
        }

        if (this.conversationHistory.length === 0) {
            container.innerHTML = '<div class="history-empty">아직 대화 기록이 없습니다</div>';
            return;
        }

        container.innerHTML = '';

        // Display in reverse order (newest first)
        [...this.conversationHistory].reverse().forEach((item, index) => {
            const historyItem = document.createElement('div');
            historyItem.className = 'history-item';

            const wordsDisplay = item.words.map(w => this.getGestureEmoji(w) + ' ' + w).join(' → ');

            historyItem.innerHTML = `
                <div class="history-gesture">${item.sentence}</div>
                <div class="history-meta">
                    <span class="history-confidence" style="font-size: 0.85em;">📝 ${wordsDisplay}</span>
                    <span class="history-time">🕒 ${item.timestamp.toLocaleTimeString()}</span>
                </div>
            `;

            container.appendChild(historyItem);
        });
    }

    clearConversationHistory() {
        this.conversationHistory = [];
        this.conversationSentenceCount = 0;
        document.getElementById('conversationSentenceCount').textContent = 0;
        this.updateConversationHistory();
    }

    // ============================================
    // GESTURE VIEWER (3D Visualization)
    // ============================================

    async openGestureViewer(modelName) {
        try {
            // Fetch model info
            const response = await fetch(`/api/models/${encodeURIComponent(modelName)}/info`);
            const data = await response.json();

            if (!data.success) {
                alert('모델 정보를 불러올 수 없습니다: ' + data.message);
                return;
            }

            // Store current model info
            this.currentViewerModel = modelName;
            this.currentViewerLabels = data.labels || [];

            // Show modal
            const modal = document.getElementById('gestureViewerModal');
            modal.style.display = 'flex';

            // Update title
            const titleText = data.available_labels > 0
                ? `제스처 시각화(Beta) - ${modelName} (${data.available_labels}/${data.total_labels})`
                : `제스처 시각화(Beta) - ${modelName}`;
            document.getElementById('gestureViewerTitle').textContent = titleText;

            // Initialize 3D viewer if not already initialized
            if (!this.gestureViewer3D) {
                this.initGestureViewer3D();
            }

            // Load gesture list
            await this.loadGestureList(data.labels);

            if (data.labels.length === 0) {
                alert(`이 모델에는 수집된 데이터가 있는 제스처가 없습니다.\n전체 ${data.total_labels}개 제스처 중 데이터가 수집된 제스처가 없습니다.`);
            }

        } catch (error) {
            console.error('제스처 뷰어 열기 오류:', error);
            alert('제스처 뷰어를 열 수 없습니다: ' + error.message);
        }
    }

    closeGestureViewer() {
        const modal = document.getElementById('gestureViewerModal');
        modal.style.display = 'none';

        // Clear 3D viewer
        if (this.gestureViewer3D) {
            this.gestureViewer3D.clearHandStatic();
        }

        // Show placeholder
        document.getElementById('gestureViewerPlaceholder').style.display = 'block';
        document.getElementById('gestureInfoPanel').style.display = 'none';
    }

    initGestureViewer3D() {
        const canvas = document.getElementById('gestureViewerCanvas');
        if (!canvas) {
            console.error('Gesture viewer canvas not found');
            return;
        }

        // Wait for canvas to be fully rendered
        setTimeout(() => {
            // Create a simple 3D viewer
            this.gestureViewer3D = new GestureViewer3D(canvas);

            // Auto rotate toggle
            const autoRotateToggle = document.getElementById('gestureViewerAutoRotate');
            if (autoRotateToggle) {
                autoRotateToggle.addEventListener('change', (e) => {
                    this.gestureViewer3D.setAutoRotate(e.target.checked);
                });
            }
        }, 100);
    }

    async loadGestureList(labels) {
        const container = document.getElementById('gestureListContainer');
        container.innerHTML = '';

        if (!labels || labels.length === 0) {
            container.innerHTML = '<div class="empty-state">수집된 데이터가 있는 제스처가 없습니다</div>';
            document.getElementById('gestureCountBadge').textContent = '0';
            return;
        }

        // Update badge
        document.getElementById('gestureCountBadge').textContent = labels.length;

        // Create gesture items
        labels.forEach(label => {
            const item = document.createElement('div');
            item.className = 'gesture-card';
            item.style.cursor = 'pointer';
            item.style.padding = '12px';
            item.style.margin = '8px 0';
            item.style.background = 'rgba(255, 255, 255, 0.05)';
            item.style.borderRadius = '8px';
            item.style.transition = 'all 0.3s ease';
            item.innerHTML = `
                <div style="display: flex; align-items: center; gap: 10px;">
                    <span style="font-size: 1.5em;">${this.getGestureEmoji(label)}</span>
                    <span style="flex: 1; font-weight: 500;">${label}</span>
                    <span style="font-size: 0.8em; opacity: 0.6;">👁️</span>
                </div>
            `;

            item.addEventListener('mouseenter', () => {
                item.style.background = 'rgba(255, 255, 255, 0.1)';
                item.style.transform = 'translateX(5px)';
            });

            item.addEventListener('mouseleave', () => {
                item.style.background = 'rgba(255, 255, 255, 0.05)';
                item.style.transform = 'translateX(0)';
            });

            item.addEventListener('click', () => {
                this.viewGesture(label);
            });

            container.appendChild(item);
        });
    }

    async viewGesture(gestureName) {
        try {
            // Fetch gesture sample data
            const response = await fetch(`/api/collector/gesture/${encodeURIComponent(gestureName)}/sample`);
            const data = await response.json();

            if (!data.success) {
                alert('제스처 데이터를 불러올 수 없습니다: ' + data.message);
                return;
            }

            // Hide placeholder
            document.getElementById('gestureViewerPlaceholder').style.display = 'none';

            // Show info panel
            document.getElementById('gestureInfoPanel').style.display = 'block';
            document.getElementById('currentGestureName').textContent = gestureName;
            document.getElementById('currentGestureSamples').textContent = data.total_samples;

            // Display in 3D viewer
            if (this.gestureViewer3D) {
                if (data.landmarks && Array.isArray(data.landmarks) && data.landmarks.length > 0) {
                    // Validate first landmark to check format
                    let valid = true;
                    const lm = data.landmarks[0];

                    if (Array.isArray(lm)) {
                        // Array format [x, y, z]
                        if (lm.length >= 3 && typeof lm[0] === 'number' && typeof lm[1] === 'number' && typeof lm[2] === 'number') {
                            valid = true;
                        } else {
                            valid = false;
                        }
                    } else if (typeof lm === 'object' && lm !== null) {
                        // Object format {x, y, z}
                        if (typeof lm.x === 'number' && typeof lm.y === 'number' && typeof lm.z === 'number') {
                            valid = true;
                        } else {
                            valid = false;
                        }
                    } else {
                        valid = false;
                    }

                    if (valid) {
                        this.gestureViewer3D.displayHandStatic(data.landmarks);
                    } else {
                        console.error('Invalid landmark format:', lm);
                        alert('랜드마크 데이터 형식이 올바르지 않습니다.');
                    }
                } else {
                    console.error('No landmarks in data');
                    alert('이 제스처에는 랜드마크 데이터가 없습니다.');
                }
            } else {
                console.error('gestureViewer3D not initialized');
                alert('3D 뷰어가 초기화되지 않았습니다. 잠시 후 다시 시도해주세요.');
            }

        } catch (error) {
            console.error('제스처 표시 오류:', error);
            alert('제스처를 표시할 수 없습니다: ' + error.message);
        }
    }
}

// ============================================
// GESTURE VIEWER 3D CLASS
// ============================================

class GestureViewer3D {
    constructor(canvas) {
        this.canvas = canvas;
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.handGroup = null;
        this.autoRotate = false;
        this.animationId = null;

        this.init();
    }

    init() {
        // Scene
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x0a0a0a);

        // Get actual canvas dimensions
        const rect = this.canvas.getBoundingClientRect();
        const width = rect.width || this.canvas.clientWidth || 800;
        const height = rect.height || this.canvas.clientHeight || 600;

        // Camera
        this.camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000);
        this.camera.position.set(0, 0, 5);
        this.camera.lookAt(0, 0, 0);

        // Renderer
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: true
        });
        this.renderer.setSize(width, height, false);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

        // Lighting
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
        this.scene.add(ambientLight);

        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.6);
        directionalLight.position.set(5, 5, 5);
        this.scene.add(directionalLight);

        const pointLight = new THREE.PointLight(0xffffff, 0.4);
        pointLight.position.set(-5, 3, 5);
        this.scene.add(pointLight);

        // Grid
        const grid = new THREE.GridHelper(10, 10, 0x444444, 0x222222);
        this.scene.add(grid);

        // Axis helper
        const axisHelper = new THREE.AxesHelper(3);
        this.scene.add(axisHelper);

        // Mouse controls
        this.setupMouseControls();

        // Handle resize
        window.addEventListener('resize', () => this.onResize());

        // Start animation loop
        this.animate();
    }

    setupMouseControls() {
        let isDragging = false;
        let previousMousePosition = { x: 0, y: 0 };

        this.canvas.addEventListener('mousedown', (e) => {
            isDragging = true;
            previousMousePosition = { x: e.clientX, y: e.clientY };
        });

        this.canvas.addEventListener('mousemove', (e) => {
            if (isDragging && this.handGroup) {
                const deltaX = e.clientX - previousMousePosition.x;
                const deltaY = e.clientY - previousMousePosition.y;

                this.handGroup.rotation.y += deltaX * 0.01;
                this.handGroup.rotation.x += deltaY * 0.01;

                previousMousePosition = { x: e.clientX, y: e.clientY };
            }
        });

        this.canvas.addEventListener('mouseup', () => {
            isDragging = false;
        });

        this.canvas.addEventListener('mouseleave', () => {
            isDragging = false;
        });

        this.canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const zoomSpeed = 0.1;
            const direction = e.deltaY > 0 ? 1 : -1;
            const distance = this.camera.position.length();
            const newDistance = distance + direction * zoomSpeed;

            if (newDistance > 2 && newDistance < 20) {
                this.camera.position.multiplyScalar(newDistance / distance);
            }
        });
    }

    animate() {
        this.animationId = requestAnimationFrame(() => this.animate());

        try {
            if (this.autoRotate && this.handGroup) {
                this.handGroup.rotation.y += 0.01;
            }

            this.renderer.render(this.scene, this.camera);
        } catch (error) {
            console.error('Animation error:', error);
            // Don't stop animation loop, just skip this frame
        }
    }

    displayHandStatic(landmarks) {
        if (!landmarks || landmarks.length === 0) {
            console.error('No landmarks provided');
            return;
        }

        if (landmarks.length < 21) {
            console.error('Insufficient landmarks:', landmarks.length);
            return;
        }

        // Clear previous hand
        this.clearHandStatic();

        // Create hand group
        this.handGroup = new THREE.Group();

        // Convert landmarks to 3D positions with validation
        const scale = 4;
        const positions = [];

        for (let i = 0; i < landmarks.length; i++) {
            const lm = landmarks[i];
            let x, y, z;

            // Handle both object {x, y, z} and array [x, y, z] formats
            if (Array.isArray(lm)) {
                // Array format: [x, y, z]
                x = lm[0];
                y = lm[1];
                z = lm[2];
            } else if (typeof lm === 'object' && lm !== null) {
                // Object format: {x, y, z}
                x = lm.x;
                y = lm.y;
                z = lm.z;
            } else {
                console.error('Invalid landmark format at index', i, ':', lm);
                return;
            }

            // Validate landmark values
            if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number' ||
                isNaN(x) || isNaN(y) || isNaN(z)) {
                console.error('Invalid landmark values at index', i, ':', {x, y, z});
                return;
            }

            positions.push(new THREE.Vector3(
                (x - 0.5) * scale,
                (0.5 - y) * scale,
                -z * scale
            ));
        }

        // Skin material
        const skinMaterial = new THREE.MeshPhongMaterial({
            color: 0xffdbac,
            specular: 0x111111,
            shininess: 30,
            transparent: true,
            opacity: 0.95
        });

        const jointMaterial = new THREE.MeshPhongMaterial({
            color: 0xffc896,
            specular: 0x111111,
            shininess: 20
        });

        // Define finger segments
        const fingerSegments = [
            [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
            [5, 6], [6, 7], [7, 8],                // Index
            [9, 10], [10, 11], [11, 12],           // Middle
            [13, 14], [14, 15], [15, 16],          // Ring
            [17, 18], [18, 19], [19, 20],          // Pinky
            [0, 5], [5, 9], [9, 13], [13, 17], [0, 17] // Palm
        ];

        const landmarkSize = 0.05;

        // Create cylinders for segments
        fingerSegments.forEach(([startIdx, endIdx]) => {
            // Validate indices
            if (startIdx >= positions.length || endIdx >= positions.length) {
                console.warn('Invalid segment indices:', startIdx, endIdx);
                return;
            }

            const start = positions[startIdx];
            const end = positions[endIdx];

            // Validate positions
            if (isNaN(start.x) || isNaN(start.y) || isNaN(start.z) ||
                isNaN(end.x) || isNaN(end.y) || isNaN(end.z)) {
                console.warn('NaN in segment positions:', startIdx, endIdx);
                return;
            }

            const direction = new THREE.Vector3().subVectors(end, start);
            const length = direction.length();

            // Skip if length is invalid
            if (length === 0 || isNaN(length)) {
                console.warn('Invalid segment length:', startIdx, endIdx, length);
                return;
            }

            const center = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

            let radius;
            if ([0, 5, 9, 13, 17].includes(startIdx)) {
                radius = landmarkSize * 2.5;
            } else if ([4, 8, 12, 16, 20].includes(endIdx)) {
                radius = landmarkSize * 1.2;
            } else {
                radius = landmarkSize * 1.8;
            }

            try {
                const geometry = new THREE.CylinderGeometry(radius, radius, length, 12);
                const cylinder = new THREE.Mesh(geometry, skinMaterial);
                cylinder.position.copy(center);

                const quaternion = new THREE.Quaternion();
                const up = new THREE.Vector3(0, 1, 0);
                quaternion.setFromUnitVectors(up, direction.normalize());
                cylinder.setRotationFromQuaternion(quaternion);

                this.handGroup.add(cylinder);
            } catch (error) {
                console.error('Error creating cylinder for segment', startIdx, endIdx, ':', error);
            }
        });

        // Create spheres at joints
        const jointIndices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

        jointIndices.forEach(idx => {
            // Validate index
            if (idx >= positions.length) {
                console.warn('Invalid joint index:', idx);
                return;
            }

            const pos = positions[idx];

            // Validate position
            if (isNaN(pos.x) || isNaN(pos.y) || isNaN(pos.z)) {
                console.warn('NaN in joint position at index', idx);
                return;
            }

            let jointRadius;
            if (idx === 0) {
                jointRadius = landmarkSize * 3;
            } else if ([4, 8, 12, 16, 20].includes(idx)) {
                jointRadius = landmarkSize * 1.5;
            } else {
                jointRadius = landmarkSize * 2;
            }

            try {
                const geometry = new THREE.SphereGeometry(jointRadius, 16, 16);
                const sphere = new THREE.Mesh(geometry, jointMaterial);
                sphere.position.copy(positions[idx]);
                this.handGroup.add(sphere);
            } catch (error) {
                console.error('Error creating sphere at joint', idx, ':', error);
            }
        });

        // Create palm mesh
        const palmIndices = [0, 5, 9, 13, 17];
        const palmVertices = [];

        // Validate palm indices and positions
        let validPalm = true;
        for (const idx of palmIndices) {
            if (idx >= positions.length) {
                console.error('Palm index out of range:', idx);
                validPalm = false;
                break;
            }
            const pos = positions[idx];
            if (isNaN(pos.x) || isNaN(pos.y) || isNaN(pos.z)) {
                console.error('NaN in palm position at index', idx, ':', pos);
                validPalm = false;
                break;
            }
            palmVertices.push(pos.x, pos.y, pos.z);
        }

        if (validPalm && palmVertices.length === 15) {
            try {
                const palmFaces = [0, 1, 2, 0, 2, 3, 0, 3, 4];
                const palmGeometry = new THREE.BufferGeometry();
                palmGeometry.setAttribute('position', new THREE.Float32BufferAttribute(palmVertices, 3));
                palmGeometry.setIndex(palmFaces);
                palmGeometry.computeVertexNormals();

                const palmMesh = new THREE.Mesh(palmGeometry, skinMaterial);
                this.handGroup.add(palmMesh);
            } catch (error) {
                console.error('Error creating palm mesh:', error);
            }
        } else {
            console.warn('Skipping palm mesh due to invalid data');
        }

        this.scene.add(this.handGroup);
    }

    clearHandStatic() {
        if (this.handGroup) {
            this.handGroup.children.forEach(child => {
                if (child.geometry) child.geometry.dispose();
                if (child.material) child.material.dispose();
            });
            this.scene.remove(this.handGroup);
            this.handGroup = null;
        }
    }

    setAutoRotate(enabled) {
        this.autoRotate = enabled;
    }

    onResize() {
        const rect = this.canvas.getBoundingClientRect();
        const width = rect.width || this.canvas.clientWidth;
        const height = rect.height || this.canvas.clientHeight;

        if (width > 0 && height > 0) {
            this.camera.aspect = width / height;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(width, height, false);
        }
    }
}

// Initialize on page load
window.addEventListener('DOMContentLoaded', () => {
    window.kslWorkspace = new KSLWorkspace();
});
