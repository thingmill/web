module.exports = {
    apps: [{
        name: 'thingmill.web',
        script: 'index.js',
        cwd: __dirname,
        exec_mode: 'fork',
        instances: 1,
        env: {
            NODE_ENV: 'production',
            HOST: '0.0.0.0',
            PORT: 3000
        },
        max_memory_restart: '250M',
        restart_delay: 3000,
        max_restarts: 10,
        min_uptime: '10s',
        time: true
    }]
}
