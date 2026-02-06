import { randomBytes } from 'crypto';

function getRandomPrice(basePrice: number): number {
  // Generate a random factor: either 1.03 (increase) or 0.97 (decrease)
  const factor = Math.random() < 0.5 ? 1.03 : 0.97;

  // Calculate the new price
  return Math.round(basePrice * factor);
}

function generateShortPid(): string {
  // Generate 4 random bytes (8 hex characters)
  return randomBytes(4).toString('hex');
}

export { getRandomPrice, generateShortPid };
