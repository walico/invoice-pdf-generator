document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('invoiceForm');
  const generateBtn = document.getElementById('generateBtn');
  const errorMessage = document.getElementById('errorMessage');
  const addLineItemBtn = document.getElementById('addLineItem');
  const lineItemsContainer = document.getElementById('lineItemsContainer');
  const signatureInput = document.getElementById('signature');
  const signaturePreview = document.getElementById('signaturePreview');
  const signaturePreviewImg = document.getElementById('signaturePreviewImg');
  const removeSignatureBtn = document.getElementById('removeSignature');
  const DEFAULT_LOGO_PATH = '/01_NO9%20STUDIO-01.jpeg';

  // Hardcoded footer values (rendered to PDF)
  const FOOTER_CONFIG = {
    thankYouHeading: 'THANK YOU',
    paymentAccountName: 'Waliko Kaunga',
    paymentAccountNumber: '9100006745951',
    paymentIban: '',
    paymentBankInfo: 'Standard Bank',
    paymentAddress: '',
  };

  let logoBase64 = null;
  let signatureBase64 = null;

  // Load default logo from public folder
  fetch(DEFAULT_LOGO_PATH)
    .then((res) => res.blob())
    .then((blob) => {
      const reader = new FileReader();
      reader.onload = () => { logoBase64 = reader.result; };
      reader.readAsDataURL(blob);
    })
    .catch(() => { /* no logo if fetch fails */ });

  if (signatureInput) {
    signatureInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file || !file.type.startsWith('image/')) {
        signatureBase64 = null;
        if (signaturePreview) signaturePreview.hidden = true;
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        signatureBase64 = reader.result;
        if (signaturePreviewImg) signaturePreviewImg.src = signatureBase64;
        if (signaturePreview) signaturePreview.hidden = false;
      };
      reader.readAsDataURL(file);
    });
  }

  if (removeSignatureBtn) {
    removeSignatureBtn.addEventListener('click', () => {
      signatureBase64 = null;
      if (signatureInput) signatureInput.value = '';
      if (signaturePreview) signaturePreview.hidden = true;
    });
  }

  // Set default date to today
  const dateInput = document.getElementById('invoiceDate');
  if (dateInput && !dateInput.value) {
    dateInput.valueAsDate = new Date();
  }

  function getBillingType() {
    return document.querySelector('input[name="billingType"]:checked')?.value || 'duration';
  }

  function hasAnyDownPayment() {
    if (getBillingType() !== 'duration') return false;
    return Array.from(lineItemsContainer.querySelectorAll('input[name="includeDownPayment"]')).some((cb) => cb.checked);
  }

  function toggleLineItemFields() {
    const type = getBillingType();
    lineItemsContainer.querySelectorAll('.line-item').forEach((item) => {
      const durationFields = item.querySelector('.duration-fields');
      const hourlyFields = item.querySelector('.hourly-fields');
      if (durationFields) durationFields.style.display = type === 'duration' ? '' : 'none';
      if (hourlyFields) hourlyFields.style.display = type === 'hourly' ? '' : 'none';
    });
    toggleDownPaymentSection();
  }

  function toggleDownPaymentSection() {
    const show = hasAnyDownPayment();
    const section = document.getElementById('downPaymentSection');
    const percentGroup = document.getElementById('downPaymentPercentGroup');
    if (section) section.hidden = !show;
    if (percentGroup) percentGroup.style.display = show ? '' : 'none';
  }

  document.querySelectorAll('input[name="billingType"]').forEach((radio) => {
    radio.addEventListener('change', toggleLineItemFields);
  });

  lineItemsContainer.addEventListener('change', (e) => {
    if (e.target.name === 'includeDownPayment') toggleDownPaymentSection();
  });

  toggleDownPaymentSection();

  // Add line item
  addLineItemBtn.addEventListener('click', () => {
    const index = lineItemsContainer.querySelectorAll('.line-item').length;
    const billingType = getBillingType();
    const newItem = document.createElement('div');
    newItem.className = 'line-item';
    newItem.dataset.index = index;
    newItem.innerHTML = `
      <div class="form-group">
        <label>Description</label>
        <input type="text" name="description" placeholder="Design mobile application">
      </div>
      <div class="form-group">
        <label>Sub-description</label>
        <input type="text" name="subDescription" placeholder="Define, conceptualize and design for your new application.">
      </div>
      <div class="form-row duration-fields" style="display:${billingType === 'duration' ? '' : 'none'}">
        <div class="form-group">
          <label>Duration</label>
          <input type="number" name="durationValue" min="1" placeholder="3">
        </div>
        <div class="form-group">
          <label>Unit</label>
          <select name="durationUnit">
            <option value="weeks">Weeks</option>
            <option value="months" selected>Months</option>
          </select>
        </div>
        <div class="form-group">
          <label>Amount (K)</label>
          <input type="text" name="amount" placeholder="7,000.00">
        </div>
        <div class="form-group down-payment-check">
          <label>Include down payment</label>
          <input type="checkbox" name="includeDownPayment">
        </div>
      </div>
      <div class="form-row hourly-fields" style="display:${billingType === 'hourly' ? '' : 'none'}">
        <div class="form-group">
          <label>Hours</label>
          <input type="number" name="hours" min="0" step="0.5" placeholder="100">
        </div>
        <div class="form-group">
          <label>Rate per hour (K)</label>
          <input type="text" name="rate" placeholder="70,00">
        </div>
      </div>
      <button type="button" class="btn btn-secondary remove-line-item">Remove</button>
    `;
    lineItemsContainer.appendChild(newItem);

    newItem.querySelector('.remove-line-item').addEventListener('click', () => {
      newItem.remove();
    });
  });

  // Remove line item (delegate)
  lineItemsContainer.addEventListener('click', (e) => {
    if (e.target.classList.contains('remove-line-item')) {
      const item = e.target.closest('.line-item');
      if (lineItemsContainer.querySelectorAll('.line-item').length > 1) {
        item.remove();
      }
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorMessage.hidden = true;
    errorMessage.textContent = '';

    const billingType = getBillingType();
    const lineItems = [];
    lineItemsContainer.querySelectorAll('.line-item').forEach((item) => {
      const description = item.querySelector('input[name="description"]')?.value?.trim();
      const subDescription = item.querySelector('input[name="subDescription"]')?.value?.trim();

      if (!description) return;

      function parseAmount(val) {
        const s = String(val || '0').trim();
        if (/,\d{1,2}$/.test(s)) return parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0;
        return parseFloat(s.replace(/,/g, '')) || 0;
      }

      if (billingType === 'duration') {
        const durationValue = parseInt(item.querySelector('input[name="durationValue"]')?.value, 10) || 0;
        const durationUnit = item.querySelector('select[name="durationUnit"]')?.value || 'months';
        const amount = parseAmount(item.querySelector('input[name="amount"]')?.value);
        const includeDownPayment = item.querySelector('input[name="includeDownPayment"]')?.checked ?? false;
        lineItems.push({ billingType: 'duration', description, subDescription, durationValue, durationUnit, amount, includeDownPayment });
      } else {
        const hours = parseFloat(item.querySelector('input[name="hours"]')?.value) || 0;
        const rate = parseAmount(item.querySelector('input[name="rate"]')?.value);
        lineItems.push({ billingType: 'hourly', description, subDescription, hours, rate });
      }
    });

    if (lineItems.length === 0) {
      errorMessage.textContent = 'Please add at least one line item with a description.';
      errorMessage.hidden = false;
      return;
    }

    if (billingType === 'duration') {
      const invalid = lineItems.some((i) => !i.amount || i.amount <= 0);
      if (invalid) {
        errorMessage.textContent = 'Please enter a valid amount for each line item.';
        errorMessage.hidden = false;
        return;
      }
    } else {
      const invalid = lineItems.some((i) => !i.hours || !i.rate);
      if (invalid) {
        errorMessage.textContent = 'Please enter hours and rate for each line item.';
        errorMessage.hidden = false;
        return;
      }
    }

    const downPaymentPercent = parseFloat(document.getElementById('downPaymentPercent')?.value) || 40;

    const payload = {
      company: {
        name: document.getElementById('companyName').value.trim(),
        website: document.getElementById('companyWebsite')?.value?.trim() || '',
        email: document.getElementById('companyEmail')?.value?.trim() || '',
        phone: document.getElementById('companyPhone')?.value?.trim() || '',
        logo: logoBase64 || undefined,
      },
      invoice: {
        date: document.getElementById('invoiceDate').value,
        number: document.getElementById('invoiceNumber').value.trim(),
      },
      client: {
        name: document.getElementById('clientName').value.trim(),
        companyNumber: document.getElementById('clientCompanyNumber').value.trim(),
        address: document.getElementById('clientAddress')?.value?.trim() || '',
      },
      billingType,
      lineItems,
      downPaymentPercent,
      taxRate: parseFloat(document.getElementById('taxRate').value) || 21,
      ...FOOTER_CONFIG,
      paymentTerms: `A ${downPaymentPercent}% down payment is required upon approval of this invoice to commence work. The remaining balance is due in full upon final delivery of the project.`,
      signature: signatureBase64,
      signatureName: document.getElementById('signatureName')?.value?.trim() || '',
    };

    generateBtn.disabled = true;
    generateBtn.textContent = 'Generating...';

    try {
      const response = await fetch('/generate-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: response.statusText }));
        throw new Error(err.error || `Server error: ${response.status}`);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `invoice-${payload.invoice.number.replace(/\//g, '-')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      errorMessage.textContent = err.message || 'Failed to generate PDF.';
      errorMessage.hidden = false;
    } finally {
      generateBtn.disabled = false;
      generateBtn.textContent = 'Generate PDF';
    }
  });
});
