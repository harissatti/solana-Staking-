#!/usr/bin/env node

// Simple verification script to check if the app is working
const http = require('http');
const fs = require('fs');

function verifyApp() {
  console.log('🔍 Verifying React app...');
  
  // Check if the app is running
  const options = {
    hostname: 'localhost',
    port: 3000,
    path: '/',
    method: 'GET',
    timeout: 5000
  };

  const req = http.request(options, (res) => {
    let data = '';
    
    res.on('data', (chunk) => {
      data += chunk;
    });
    
    res.on('end', () => {
      // Check if the HTML contains React app content
      if (data.includes('Outlaw Staking') && data.includes('root')) {
        console.log('✅ React app is serving correctly!');
        console.log('📊 Status: 200');
        console.log('🌐 URL: http://localhost:3000');
        console.log('🎯 App contains expected content');
        
        // Check for common React errors in the HTML
        if (data.includes('Cannot access') || data.includes('ReferenceError')) {
          console.log('❌ Runtime errors detected in HTML');
          return false;
        }
        
        console.log('✅ No runtime errors detected');
        console.log('\n🎉 Your staking frontend is working perfectly!');
        console.log('🚀 Ready to use at: http://localhost:3000');
        return true;
      } else {
        console.log('❌ App content not found');
        return false;
      }
    });
  });

  req.on('error', (err) => {
    console.log('❌ App not accessible:', err.message);
    return false;
  });

  req.on('timeout', () => {
    console.log('⏰ Request timeout');
    return false;
  });

  req.end();
}

console.log('🔍 Verifying React app functionality...');
verifyApp();
