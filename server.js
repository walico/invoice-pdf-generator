const express = require('express');
const bodyParser = require('body-parser');
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(bodyParser.json({ limit: '100mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function formatDate(isoDate) {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const day = String(date.getDate()).padStart(2, '0');
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

function formatCurrency(amount) {
  return 'K' + amount.toLocaleString('en', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

app.post('/generate-pdf', async (req, res) => {
  try {
    const payload = req.body;

    if (!payload.company?.name || !payload.invoice?.number || !payload.client?.name) {
      return res.status(400).json({ error: 'Missing required fields: company name, invoice number, client name' });
    }

    const lineItems = payload.lineItems || [];
    if (lineItems.length === 0) {
      return res.status(400).json({ error: 'At least one line item is required' });
    }

    const taxRate = payload.taxRate ?? 21;
    const billingType = payload.billingType || 'hourly';
    const downPaymentPercent = Math.min(100, Math.max(0, parseFloat(payload.downPaymentPercent) || 40));

    function parseAmount(str) {
      if (!str) return 0;
      const s = String(str).trim();
      // European format: 7.000,00 (comma = decimal)
      if (/,\d{1,2}$/.test(s)) {
        return parseFloat(s.replace(/\./g, '').replace(',', '.')) || 0;
      }
      // English format: 7,000.00 (comma = thousands)
      return parseFloat(s.replace(/,/g, '')) || 0;
    }

    let subtotal = 0;
    let lineItemsHtml = '';
    let tableHeaders = '';

    let downPaymentTotal = 0;
    const anyIncludeDownPayment = billingType === 'duration' && lineItems.some((i) => i.includeDownPayment === true);

    if (billingType === 'duration') {
      if (anyIncludeDownPayment) {
        tableHeaders = `<th>Description</th><th>Duration</th><th>Amount</th><th>Down Payment (${downPaymentPercent}%)</th>`;
      } else {
        tableHeaders = '<th>Description</th><th>Duration</th><th>Amount</th>';
      }
      lineItemsHtml = lineItems.map((item) => {
        const amount = parseAmount(item.amount);
        const includeDownPayment = item.includeDownPayment === true;
        const downPayment = includeDownPayment ? amount * (downPaymentPercent / 100) : 0;
        if (includeDownPayment) downPaymentTotal += downPayment;
        subtotal += amount;

        const desc = escapeHtml(item.description || '');
        const subDesc = item.subDescription
          ? `<div class="service-subdescription">${escapeHtml(item.subDescription)}</div>`
          : '';
        const duration = `${item.durationValue || 0} ${(item.durationUnit || 'months')}`;
        const downPaymentCell = anyIncludeDownPayment
          ? (includeDownPayment ? formatCurrency(downPayment) : '—')
          : '';

        return `<tr>
          <td><div class="service-description">${desc}</div>${subDesc}</td>
          <td>${duration}</td>
          <td>${formatCurrency(amount)}</td>${anyIncludeDownPayment ? `<td>${downPaymentCell}</td>` : ''}
        </tr>`;
      }).join('');
    } else {
      tableHeaders = '<th>Description</th><th>Hours</th><th>Rate per hour</th>';
      lineItemsHtml = lineItems.map((item) => {
        const hours = parseFloat(item.hours) || 0;
        const rate = parseAmount(item.rate);
        subtotal += hours * rate;

        const desc = escapeHtml(item.description || '');
        const subDesc = item.subDescription
          ? `<div class="service-subdescription">${escapeHtml(item.subDescription)}</div>`
          : '';

        return `<tr>
          <td><div class="service-description">${desc}</div>${subDesc}</td>
          <td>${hours}</td>
          <td>${formatCurrency(rate)}</td>
        </tr>`;
      }).join('');
    }

    const total = subtotal;

    const downPaymentHtml = billingType === 'duration' && downPaymentTotal > 0
      ? `<div class="totals-row"><span class="totals-label">DOWN PAYMENT (${downPaymentPercent}%)</span><span class="totals-value">${formatCurrency(downPaymentTotal)}</span></div>`
      : '';

    const clientParts = [escapeHtml(payload.client.name)];
    if (payload.client.companyNumber) {
      const companyNum = String(payload.client.companyNumber).replace(/^company\s*number\s*:\s*/i, '').trim();
      if (companyNum) clientParts.push(escapeHtml(companyNum));
    }
    if (payload.client.address) {
      clientParts.push(payload.client.address.split('\n').map(escapeHtml).join('<br>'));
    }
    const clientDetails = clientParts.join('<br>');

    const companyName = payload.company?.name || '';
    let logoData = payload.company?.logo;
    if (!logoData) {
      const defaultLogoPath = path.join(__dirname, 'public', '01_NO9 STUDIO-01.jpeg');
      if (fs.existsSync(defaultLogoPath)) {
        logoData = 'data:image/jpeg;base64,' + fs.readFileSync(defaultLogoPath).toString('base64');
      }
    }
    const logoHtml = logoData
      ? `<img src="${logoData}" alt="Logo" class="invoice-logo">`
      : `<span class="header-logo-placeholder">${(companyName.charAt(0) || 'm').toLowerCase()}.</span>`;

    const contactParts = [];
    if (payload.company?.website) contactParts.push(payload.company.website);
    if (payload.company?.email) contactParts.push(payload.company.email);
    if (payload.company?.phone) contactParts.push(payload.company.phone);
    const senderContact = contactParts.length > 0 ? contactParts.map(escapeHtml).join('<br>') : '—';

    const signatureBlock = payload.signature
      ? `<img src="${payload.signature}" alt="Signature" class="footer-signature-img"><br><span class="footer-signature-name">${escapeHtml(payload.signatureName || '')}</span>`
      : escapeHtml(payload.signatureName || '');

    const year = new Date().getFullYear();
    const copyrightText = escapeHtml(`${companyName}. All Rights Reserved © ${year}`);

    const companyEmail = escapeHtml(payload.company?.email || '');

    const thankYouHeading = escapeHtml(String(payload.thankYouHeading || 'THANK YOU'));

    const accountName = escapeHtml(String(payload.paymentAccountName || 'Waliko Kaunga'));
    const accountNumber = escapeHtml(String(payload.paymentAccountNumber || '910006745951'));
    const bankInfo = escapeHtml(String(payload.paymentBankInfo || 'Standard Bank'));
    const iban = escapeHtml(payload.paymentIban || '');
    const paymentAddress = escapeHtml((payload.paymentAddress || '').replace(/\n/g, '<br>'));
    const paymentInfoParts = [
      `Account #: ${accountNumber}`,
      `Account name: ${accountName}`,
    ];
    if (iban) paymentInfoParts.push(`IBAN: ${iban}`);
    paymentInfoParts.push(`Bank info: ${bankInfo}`);
    if (paymentAddress) paymentInfoParts.push(paymentAddress);
    const paymentInfoHtml = paymentInfoParts.join('<br>');

    const termsDefault = `A ${downPaymentPercent}% down payment is required upon approval of this invoice to commence work. The remaining balance is due in full upon final delivery of the project.`;
    const termsHtml = String(payload.paymentTerms || termsDefault)
      .split('\n').map(escapeHtml).join('<br>');

    const templatePath = path.join(__dirname, 'templates', 'invoice.html');
    let html = fs.readFileSync(templatePath, 'utf8').replace(/\r\n/g, '\n');

    const replacements = {
      '{{companyName}}': escapeHtml(companyName),
      '{{invoiceDate}}': formatDate(payload.invoice.date),
      '{{invoiceNumber}}': escapeHtml(payload.invoice.number),
      '{{clientDetails}}': clientDetails,
      '{{logoHtml}}': logoHtml,
      '{{senderContact}}': senderContact,
      '{{tableHeaders}}': tableHeaders,
      '{{lineItems}}': lineItemsHtml,
      '{{subtotal}}': formatCurrency(subtotal),
      '{{downPaymentHtml}}': downPaymentHtml,
      '{{total}}': formatCurrency(total),
      '{{thankYouHeading}}': thankYouHeading,
      '{{paymentInfoHtml}}': paymentInfoHtml,
      '{{termsHtml}}': termsHtml,
      '{{signatureBlock}}': signatureBlock,
      '{{copyrightText}}': copyrightText,
      '{{companyEmail}}': companyEmail,
    };

    const entries = Object.entries(replacements).sort((a, b) => b[0].length - a[0].length);
    for (const [key, val] of entries) {
      const replacement = val != null ? String(val) : '';
      html = html.split(key).join(replacement);
    }

    const browser = await puppeteer.launch({
      headless: 'new',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const page = await browser.newPage();
    await page.setContent(html, {
      waitUntil: 'networkidle2',
      timeout: 60000,
    });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await new Promise((r) => setTimeout(r, 300));
    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '20mm', right: '15mm', bottom: '15mm', left: '15mm' },
      preferCSSPageSize: true,
    });

    await browser.close();

    const filename = `invoice-${payload.invoice.number.replace(/\//g, '-')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(pdfBuffer);
  } catch (err) {
    console.error('PDF generation error:', err);
    res.status(500).json({ error: err.message || 'Failed to generate PDF' });
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Invoice generator running at http://localhost:${PORT}`);
});
