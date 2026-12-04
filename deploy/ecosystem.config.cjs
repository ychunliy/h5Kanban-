module.exports = {
  apps: [
    {
      name: 'grxplore-assets',
      cwd: require('node:path').resolve(__dirname, '..'),
      script: 'dist-server/server/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '600M',
      env: { APP_ENV: 'production', NODE_ENV: 'production' },
      time: true,
    },
  ],
};
