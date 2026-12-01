const express = require('express')
const dotenv = require('dotenv')
const bodyParser = require('body-parser')
const hookcord = require('hookcord')
const gravatar = require('gravatar')
const cookieParser = require('cookie-parser')
const session = require('express-session')
const flash = require('connect-flash')
const { check, validationResult } = require('express-validator')
const altchaExpress = require('altcha-lib/frameworks/express')
const { deriveKey } = require('altcha-lib/algorithms/pbkdf2')

dotenv.config()
const app = express()

const sessionSecret = process.env.SESSION_SECRET || 'change-me'
if (!process.env.SESSION_SECRET) {
    console.warn('SESSION_SECRET manquant')
}

app.set('trust proxy', true)
app.use(cookieParser(sessionSecret))
app.use(session({
    secret: sessionSecret,
    saveUninitialized: true,
    resave: false,
    cookie: { httpOnly: true, sameSite: 'lax' }
}))
app.use(flash())
app.use(bodyParser.urlencoded({ extended: true }))
app.use(bodyParser.json())

const altchaSecret = process.env.ALTCHA_HMAC_SECRET || sessionSecret
if (!process.env.ALTCHA_HMAC_SECRET) {
    console.warn('ALTCHA_HMAC_SECRET manquant')
}
let altcha = null
const altchaReady = altchaExpress.deriveHmacKeySecret(altchaSecret).then(keySecret => {
    altcha = altchaExpress.create({
        createChallengeParameters: () => ({
            algorithm: 'PBKDF2/SHA-256',
            cost: 5000,
            counter: altchaExpress.randomInt(5000, 10000),
            expiresAt: new Date(Date.now() + 20 * 60 * 1000)
        }),
        deriveKey,
        hmacSignatureSecret: altchaSecret,
        hmacKeySignatureSecret: keySecret,
        store: new altchaExpress.CappedMap({ maxSize: 5000 })
    })
})
const altchaChallenge = (req, res, next) => altcha.challengeHandler(req, res, next)
const altchaCheck = (req, res, next) => altcha.middleware({ throwOnFailure: false })(req, res, next)

const host = process.env.HOST || '0.0.0.0'
const port = process.env.PORT || 3000

app.set('view engine', 'ejs')
app.use(express.static('public', { maxAge: '7d' }))

const startYear = 2018

app.use((req, res, next) => {
    res.locals.startYear = startYear
    res.locals.currentYear = new Date().getFullYear()
    res.locals.path = req.path
    res.locals.pageTitle = null
    next()
})

const MIN_FILL_MS = 3000

function stampForm(req) {
    req.session.formShownAt = Date.now()
}

function looksLikeSpam(req) {
    if (req.body.website) return true
    const shownAt = req.session.formShownAt
    return !shownAt || (Date.now() - shownAt) < MIN_FILL_MS
}

function sendToDiscord(title, description, fields, email) {
    return new hookcord.Hook()
        .setLink(process.env.DISCORD_WEBHOOK)
        .setPayload({
            embeds: [{
                title,
                description,
                fields: fields.map(([name, value]) => ({ name, value: String(value || '-').slice(0, 1000), inline: true })),
                timestamp: new Date().toISOString(),
                thumbnail: { url: gravatar.url(email, { d: 'identicon' }, true) }
            }]
        })
        .fire()
}

app.get('/altcha/challenge', altchaChallenge)

app.get('/', function (req, res) {
    stampForm(req)
    res.render('index', { messages: req.flash() })
})

app.get('/abuse', function (req, res) {
    stampForm(req)
    res.render('legal/abuse', { messages: req.flash(), pageTitle: 'Signaler un abus' })
})

app.get('/notice', function (req, res) {
    res.render('legal/notice', { pageTitle: 'Mentions légales' })
})

app.get('/privacy', function (req, res) {
    res.render('legal/privacy', { pageTitle: 'Politique de confidentialité' })
})

app.get('/terms', function (req, res) {
    res.render('legal/terms', { pageTitle: 'Conditions d\'utilisation' })
})

app.post('/abuse_contact', altchaCheck, [
    check('abuse').exists().withMessage('Le type d\'abus est requis').isLength({ min: 2, max: 255 }).withMessage('Le type d\'abus doit être entre 2 et 255 caractères'),
    check('urls').exists().withMessage('Les URLs sont requises').isLength({ min: 5, max: 955 }).withMessage('Les URLs doivent être entre 5 et 955 caractères'),
    check('message').exists().withMessage('Le message est requis').isLength({ min: 5, max: 955 }).withMessage('Le message doit être entre 5 et 955 caractères'),
    check('email').exists().withMessage('L\'email est requis').isEmail().withMessage('L\'email doit être valide').isLength({ min: 2, max: 255 }),
], function (req, res) {
    const errors = validationResult(req)
    if (!errors.isEmpty()) {
        errors.array().forEach(error => req.flash('error', error.msg))
        return res.redirect('/abuse#abuse')
    }
    if (res.locals.altcha.error) {
        req.flash('error', 'La vérification anti-robot a échoué, cochez la case puis renvoyez le formulaire.')
        return res.redirect('/abuse#abuse')
    }
    if (looksLikeSpam(req)) {
        req.flash('success', 'Votre rapport d\'abus a été envoyé avec succès.')
        return res.redirect('/abuse#abuse')
    }

    sendToDiscord('Nouveau message abuse', 'Un nouveau signalement a été envoyé depuis le site.', [
        ['Ip', req.ip],
        ['Email', req.body.email],
        ['Type d\'abus', req.body.abuse],
        ['URLs signalées', req.body.urls],
        ['Message', req.body.message]
    ], req.body.email)
        .then(() => {
            req.session.formShownAt = null
            req.flash('success', 'Votre rapport d\'abus a été envoyé avec succès.')
            res.redirect('/abuse#abuse')
        })
        .catch(error => {
            console.error('Erreur webhook (abuse) :', error)
            req.flash('error', 'Erreur lors de l\'envoi du rapport, écrivez-nous à contact@thingmill.fr.')
            res.redirect('/abuse#abuse')
        })
})

app.post('/contact', altchaCheck, [
    check('name').exists().withMessage('Le nom est requis').isLength({ min: 2, max: 255 }).withMessage('Le nom doit être entre 2 et 255 caractères'),
    check('email').exists().withMessage('L\'email est requis').isEmail().withMessage('L\'email doit être valide').isLength({ min: 2, max: 255 }),
    check('subject').exists().isLength({ max: 255 }),
    check('message').exists().withMessage('Le message ne peut pas être vide').isLength({ min: 5, max: 955 }).withMessage('Le message doit être entre 5 et 955 caractères'),
], function (req, res) {
    const errors = validationResult(req)
    if (!errors.isEmpty()) {
        errors.array().forEach(error => req.flash('error', error.msg))
        return res.redirect('/#contact')
    }
    if (res.locals.altcha.error) {
        req.flash('error', 'La vérification anti-robot a échoué, cochez la case puis renvoyez le formulaire.')
        return res.redirect('/#contact')
    }
    if (looksLikeSpam(req)) {
        req.flash('success', 'Message envoyé, merci ! Nous revenons vers vous rapidement.')
        return res.redirect('/#contact')
    }

    sendToDiscord('Nouveau message', 'Un nouveau message a été envoyé depuis thingmill.fr', [
        ['Ip', req.ip],
        ['User-Agent', req.headers['user-agent']],
        ['Type de demande', req.body.subject],
        ['Nom', req.body.name],
        ['Email', req.body.email],
        ['Message', req.body.message]
    ], req.body.email)
        .then(() => {
            req.session.formShownAt = null
            req.flash('success', 'Message envoyé, merci ! Nous revenons vers vous rapidement.')
            res.redirect('/#contact')
        })
        .catch(error => {
            console.error('Erreur webhook (contact) :', error)
            req.flash('error', 'Erreur lors de l\'envoi, écrivez-nous directement à contact@thingmill.fr.')
            res.redirect('/#contact')
        })
})

app.use(function (req, res) {
    res.status(404).render('errors/404', { pageTitle: 'Page introuvable' })
})

altchaReady.then(() => {
    app.listen(port, host, () => {
        console.log('Application run on ' + host + ':' + port)
    })
})
