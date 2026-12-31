# calendarAgent

calendarAgent is an Express.js microservice that leverages large language models (LLMs), web scraping, and PDF parsing to generate comprehensive, yearly marketing plans for trampoline parks. It extracts structured holiday and break data from local school district calendar links and uploaded calendar PDF documents.

## Features
- **Scrape & Extract**: Parse text from provided URLs (e.g., local school calendars) and uploaded calendar PDF documents.
- **Yearly Plan Generation**: Automatically build a 12-month marketing strategy complete with broad, long-running themes (`rules`) and specific, short-term promotional days (`overrides`).
- **Multi-Source Aggregation**: Combines web links and uploaded calendar PDF files into unified scheduling context.
- **Unified LLM Wrapper**: Features fallback support for API keys (`LLM_API_KEY` and `LLM_API_KEY2`) ensuring high availability and seamless fallback.

## Setup

1. **Install Dependencies**
   ```bash
   npm install
   ```

2. **Environment Variables**
   Create a `.env` file in the root of the project with the following keys:
   ```env
   PORT=5005
   LLM_API_KEY=your_primary_api_key
   LLM_API_KEY2=your_fallback_api_key # optional
   ```

3. **Start the Service**
   ```bash
   npm start
   ```

## Endpoints

### `GET /health`
Returns the health status of the service.

### `POST /extract-holidays`
Extracts structured holiday data from a given URL or uploaded calendar PDF using LLMs.
- **Request Body**:
  ```json
  {
    "url": "https://example-school-calendar.com",
    "calendarPdf": {
      "name": "calendar.pdf",
      "data": "data:application/pdf;base64,..."
    }
  }
  ```

### `POST /generate-yearly-plan`
Generates a full marketing plan for a given year and location, incorporating localized school calendar data from both URLs and uploaded calendar PDF documents.
- **Request Body**:
  ```json
  {
    "requestId": "req-123",
    "organizationId": 1,
    "locationId": 1,
    "year": 2026,
    "parkDetails": {
      "name": "PixelPulse Play - Vaughan",
      "city": "Vaughan",
      "state": "Ontario",
      "country": "Canada",
      "timezone": "America/Toronto",
      "currency": "CAD"
    },
    "schoolDistrictCalendarUrls": [
      "https://www.ontario.ca/page/school-year-calendars"
    ],
    "calendarPdfs": [
      {
        "name": "school-calendar-2026.pdf",
        "data": "data:application/pdf;base64,..."
      }
    ]
  }
  ```

## Dependencies
- `express`
- `cors`
- `dotenv`
- `axios` (for web scraping/requests)
- `cheerio` (for HTML parsing)
- `pdf-parse` (for PDF text extraction)
### Movira Control location registry

Use Node 22.13+ or 24+ with built-in SQLite. Install locked dependencies with npm ci and start the service with npm start. Set CALENDAR_REGISTRY_TOKEN on both Calendar and the Admin backend, and set CALENDAR_AGENT_URL on Admin to the Calendar origin (local default http://127.0.0.1:5005). Set HOST=127.0.0.1 for the local pilot. GET /api/locations lists configured venues; PUT /api/venues/:locationId enables one idempotently. Both require the server-side bearer token. CALENDAR_LOCATION_DB can point to a persistent SQLite file; the default is data/locations.sqlite under the service directory. Use one persistent service instance for this registry.
For tenant holiday proposals, configure the same server-side CALENDAR_REGISTRY_TOKEN and CALENDAR_AGENT_URL on CRM. The tenant Marketing Calendar calls the CRM calendar-write route. CRM forwards the authorized location to GET /api/venues/:locationId/new-year-proposal/:year. Generating previews the fixed-date holiday. Saving in the tenant form creates the internal CRM plan.
