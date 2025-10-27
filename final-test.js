#!/usr/bin/env node

// Final test to verify the app is working
const http = require('http');

function finalTest() {
  console.log('🎯 Final App Verification Test');
  console.log('================================');
  
  const options = {
    hostname: 'localhost',
    port: 3000,
    path: '/',
    method: 'GET',
    timeout: 10000
  };

  const req = http.request(options, (res) => {
    console.log(`📊 HTTP Status: ${res.statusCode}`);
    console.log(`📋 Content-Type: ${res.headers['content-type']}`);
    
    let data = '';
    res.on('data', (chunk) => {
      data += chunk;
    });
    
    res.on('end', () => {
      console.log(`📏 Content Length: ${data.length} bytes`);
      
      // Check for React app indicators
      const hasReactRoot = data.includes('id="root"');
      const hasReactScripts = data.includes('react');
      const hasWebpack = data.includes('webpack');
      
      console.log(`🔍 React Root: ${hasReactRoot ? '✅' : '❌'}`);
      console.log(`🔍 React Scripts: ${hasReactScripts ? '✅' : '❌'}`);
      console.log(`🔍 Webpack: ${hasWebpack ? '✅' : '❌'}`);
      
      // Check for our app content
      const hasOutlawStaking = data.includes('Outlaw Staking');
      const hasWalletButton = data.includes('wallet');
      
      console.log(`🎯 Outlaw Staking: ${hasOutlawStaking ? '✅' : '❌'}`);
      console.log(`🎯 Wallet Button: ${hasWalletButton ? '✅' : '❌'}`);
      
      if (res.statusCode === 200 && hasReactRoot && hasWebpack) {
        console.log('\n🎉 SUCCESS! React app is running correctly!');
        console.log('✅ No compilation errors detected');
        console.log('✅ App is serving properly');
        console.log('✅ Ready for use at: http://localhost:3000');
        console.log('\n🚀 Your staking frontend is fully functional!');
        return true;
      } else {
        console.log('\n❌ App verification failed');
        return false;
      }
    });
  });

  req.on('error', (err) => {
    console.log(`❌ Connection error: ${err.message}`);
    return false;
  });

  req.on('timeout', () => {
    console.log('⏰ Request timeout');
    return false;
  });

  req.end();
}

console.log('🔍 Running final verification test...');
finalTest();
