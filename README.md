# Thingmill Website

> The Thingmill website with Express version 3.0

## Preview

<center>
<img src="https://raw.githubusercontent.com/thingmill/web/master/preview.png" alt="alt" width="350">
</center>

## Setup

1. Clone the repository: `git clone https://github.com/thingmill/web`
2. Install dependencies: `npm i`
3. Setup `.env` file (Instructions to do so below)
4. Run node server (will listen on 3000 port by default): `node index.js`

## Environment variables

In order to get the server running you will need to fill your .env file.
Create a `.env` file from the `.env.example` file at the root of the folder repository.

Description of the environment variables.

```ini
HOST=0.0.0.0 # Local ip
PORT=3000 # Port

SESSION_SECRET=XXX # Random value (openssl rand -hex 32)
ALTCHA_HMAC_SECRET=XXX # ALTCHA captcha secret, random value (openssl rand -hex 32)

DISCORD_WEBHOOK=https://discordapp.com/api/webhooks/XXX/XXX # Optionnal, if you want to send contact form to a discord channel
```
