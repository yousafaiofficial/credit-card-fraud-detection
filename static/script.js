'use strict';

document.addEventListener('DOMContentLoaded', () => {

    // ── DOM refs ─────────────────────────────────────────
    const form              = document.getElementById('predictionForm');
    const amountInput       = document.getElementById('amount');
    const hourInput         = document.getElementById('hour');
    const btnPredict        = document.getElementById('btnPredict');
    const btnText           = btnPredict.querySelector('.btn-text');
    const spinner           = document.getElementById('spinner');
    const errorBanner       = document.getElementById('errorBanner');
    const resultsContainer  = document.getElementById('resultsContainer');
    const resultCard        = document.getElementById('resultCard');
    const resultTitle       = document.getElementById('resultTitle');
    const resultIcon        = document.getElementById('resultIcon');
    const probabilityValue  = document.getElementById('probabilityValue');
    const riskBadge         = document.getElementById('riskBadge');
    const probBar           = document.getElementById('probBar');
    const detailAmount      = document.getElementById('detailAmount');
    const detailHour        = document.getElementById('detailHour');
    const detailMatchAmount = document.getElementById('detailMatchAmount');
    const detailMatchHour   = document.getElementById('detailMatchHour');
    const amountError       = document.getElementById('amountError');

    // ── Helpers ───────────────────────────────────────────

    function showError(msg) {
        errorBanner.textContent = '⚠ ' + msg;
        errorBanner.style.display = 'block';
        setTimeout(() => { errorBanner.style.display = 'none'; }, 6000);
    }

    function setLoading(isLoading) {
        btnPredict.disabled = isLoading;
        spinner.classList.toggle('active', isLoading);
        btnText.textContent = isLoading ? 'Analyzing…' : 'Analyze Transaction';
    }

    function validate() {
        const amount = parseFloat(amountInput.value);
        if (!amountInput.value || isNaN(amount) || amount <= 0) {
            amountError.textContent = 'Enter an amount greater than $0';
            amountInput.closest('.input-shell').style.borderColor = 'var(--fraud)';
            return false;
        }
        amountError.textContent = '';
        amountInput.closest('.input-shell').style.borderColor = '';
        return true;
    }

    // Clear error styling on input
    amountInput.addEventListener('input', () => {
        amountError.textContent = '';
        amountInput.closest('.input-shell').style.borderColor = '';
    });

    // ── Submit ────────────────────────────────────────────
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorBanner.style.display = 'none';

        if (!validate()) return;

        const amount = parseFloat(amountInput.value);
        const hour   = parseInt(hourInput.value, 10);

        setLoading(true);

        try {
            const response = await fetch('/predict', {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify({ amount, hour }),
            });

            const data = await response.json();

            if (!response.ok) {
                showError(data.error || `Server error (${response.status})`);
                return;
            }

            renderResult(data, amount, hour);

        } catch (err) {
            console.error('Fetch error:', err);
            showError('Could not reach the server — make sure Flask is running.');
        } finally {
            setLoading(false);
        }
    });

    // ── Render result ─────────────────────────────────────
    function renderResult(data, amount, hour) {
        const isFraud = data.prediction === 1;
        const prob    = (data.probability * 100).toFixed(1);

        // Icon + title
        resultIcon.textContent = isFraud ? '⚠️' : '✅';
        resultTitle.textContent = isFraud ? 'Fraud Detected' : 'Legitimate Transaction';
        resultTitle.style.color = isFraud ? 'var(--fraud)' : 'var(--safe)';

        // Probability
        probabilityValue.textContent = prob + '%';

        // Risk badge
        riskBadge.textContent = data.risk_level;
        riskBadge.className = 'risk-badge ' + data.risk_level;

        // Card state class
        resultCard.classList.remove('fraud', 'safe');
        resultCard.classList.add(isFraud ? 'fraud' : 'safe');

        // Details
        detailAmount.textContent      = '$' + amount.toFixed(2);
        detailHour.textContent        = String(hour).padStart(2, '0') + ':00';
        detailMatchAmount.textContent = '$' + data.matched_transaction.amount.toFixed(2);
        detailMatchHour.textContent   = String(data.matched_transaction.hour).padStart(2, '0') + ':00';

        // Show container + animate card
        resultsContainer.style.display = 'block';
        resultCard.classList.remove('visible');

        // Trigger animation on next frame
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                resultCard.classList.add('visible');
                // Animate bar after card appears
                setTimeout(() => {
                    probBar.style.width = prob + '%';
                }, 100);
            });
        });

        // Scroll to results on mobile
        if (window.innerWidth < 600) {
            resultsContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

});
