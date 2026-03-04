# Invoice PDF Generator

A web app that generates Kendo-style invoices as PDF. Fill in the form, submit, and download a professionally formatted PDF.

## Setup

```bash
npm install
npm start
```

Then open http://localhost:3000 in your browser.

## Usage

1. Enter company details (name, address, bank account)
2. Set invoice date and number
3. Add client information
4. Add one or more line items (description, hours, rate)
5. Optionally adjust tax rate and footer text
6. Click **Generate PDF** to download

## Tech Stack

- **Node.js + Express** – backend server
- **Puppeteer** – HTML-to-PDF conversion
- **Vanilla HTML/CSS/JS** – form and styling
