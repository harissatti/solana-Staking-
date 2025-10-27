#!/usr/bin/env node

// Simple script to check if the React app is running
const http = require('http');

function checkApp() {
  const options = {
    hostname: 'localhost',
    port: 3000,
    path: '/',
    method: 'GET',
    timeout: 5000
  };

  const req = http.request(options, (res) => {
    console.log('✅ React app is running successfully!');
    console.log(`📊 Status: ${res.statusCode}`);
    console.log(`🌐 URL: http://localhost:3000`);
    console.log('\n🎉 Your staking frontend is ready to use!');
    process.exit(0);
  });

  req.on('error', (err) => {
    console.log('❌ React app is not running yet...');
    console.log('⏳ Please wait a moment for the app to start');
    console.log('🔄 Or run: npm start');
    process.exit(1);
  });

  req.on('timeout', () => {
    console.log('⏰ Request timeout - app might still be starting');
    process.exit(1);
  });

  req.end();
}

console.log('🔍 Checking if React app is running...');
checkApp();
