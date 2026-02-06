// Test script for external Redis connection
const Redis = require('ioredis');

async function testExternalRedis() {
  console.log('🧪 Testing External Redis Connection...\n');

  const redisConfig = {
    host: '35.175.155.253',
    port: 6379,
    username: 'default',
    password: '', // add password
    db: 0,
    connectTimeout: 20000,
    commandTimeout: 10000,
    retryDelayOnFailover: 100,
    maxRetriesPerRequest: null,
    lazyConnect: true,
    showFriendlyErrorStack: true,
  };

  console.log('Redis config:', {
    host: redisConfig.host,
    port: redisConfig.port,
    username: redisConfig.username,
    db: redisConfig.db,
    hasPassword: !!redisConfig.password,
  });

  try {
    console.log('\n1. Creating Redis client...');
    const redis = new Redis(redisConfig);

    // Set up event listeners
    redis.on('connect', () => {
      console.log('✅ Redis connected');
    });

    redis.on('ready', () => {
      console.log('✅ Redis ready');
    });

    redis.on('error', (error) => {
      console.error('❌ Redis error:', error.message);
    });

    redis.on('close', () => {
      console.log('🔌 Redis connection closed');
    });

    redis.on('reconnecting', (delay) => {
      console.log(`🔄 Redis reconnecting in ${delay}ms`);
    });

    console.log('\n2. Attempting to connect...');
    await redis.connect();

    console.log('\n3. Testing basic operations...');

    // Test ping
    const pingResult = await redis.ping();
    console.log(`✅ Ping result: ${pingResult}`);

    // Test set/get
    await redis.set('test:connection', 'success', 'EX', 60);
    const value = await redis.get('test:connection');
    console.log(`✅ Set/Get test: ${value}`);

    // Test info
    const info = await redis.info('server');
    const serverLines = info.split('\n').filter(line =>
      line.includes('redis_version') ||
      line.includes('os') ||
      line.includes('tcp_port')
    );
    console.log('\n📊 Redis Server Info:');
    serverLines.forEach(line => {
      if (line.trim()) console.log(`   ${line.trim()}`);
    });

    // Clean up
    await redis.del('test:connection');
    await redis.quit();

    console.log('\n🎉 External Redis connection test successful!');
    console.log('\nYour Redis configuration is working correctly.');
    console.log('You can now restart your NestJS application.');

  } catch (error) {
    console.error('\n❌ Connection test failed:', error.message);

    if (error.message.includes('ETIMEDOUT')) {
      console.error('\n🔥 Troubleshooting TIMEOUT errors:');
      console.error('1. Check if the Redis server is running and accessible');
      console.error('2. Verify firewall settings allow connections to port 6379');
      console.error('3. Confirm the host IP address is correct');
      console.error('4. Check if your network allows outbound connections to this port');
    } else if (error.message.includes('ECONNREFUSED')) {
      console.error('\n🔥 Troubleshooting CONNECTION REFUSED errors:');
      console.error('1. Verify the port number (6379 is unusual for Redis)');
      console.error('2. Check if Redis is actually running on this port');
      console.error('3. Confirm the host address is reachable');
    } else if (error.message.includes('AUTH')) {
      console.error('\n🔥 Troubleshooting AUTHENTICATION errors:');
      console.error('1. Verify the username and password are correct');
      console.error('2. Check if the Redis instance requires different auth method');
      console.error('3. Confirm the user has proper permissions');
    }

    process.exit(1);
  }
}

// Run the test
testExternalRedis();
