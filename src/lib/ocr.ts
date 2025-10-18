import Tesseract from 'tesseract.js';

export interface ParsedItem {
  name: string;
  price: number;
}

export interface ParsedReceipt {
  items: ParsedItem[];
  subtotal: number;
  tax: number;
  tip: number;
  total: number;
  rawText: string;
  confidence: number;
}

const extractAmount = (text: string): number | null => {
  const amountMatch = text.match(/\$?\s*(\d+[,\d]*\.?\d{0,2})/);
  if (amountMatch) {
    const amount = parseFloat(amountMatch[1].replace(/,/g, ''));
    if (!isNaN(amount)) {
      return Math.round(amount * 100);
    }
  }
  return null;
};

const parseLineItems = (lines: string[]): ParsedItem[] => {
  const items: ParsedItem[] = [];
  const pricePattern = /\$?\s*(\d+[,\d]*\.?\d{2})\s*$/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (line.length < 2) continue;

    if (
      /subtotal|tax|tip|gratuity|total|payment|card|cash|change|thank you|receipt/i.test(line)
    ) {
      continue;
    }

    const priceMatch = line.match(pricePattern);
    if (priceMatch) {
      const priceStr = priceMatch[1];
      const price = parseFloat(priceStr.replace(/,/g, ''));

      if (!isNaN(price) && price > 0 && price < 10000) {
        const nameEndIndex = line.lastIndexOf(priceStr) - 1;
        let itemName = line.substring(0, nameEndIndex).trim();

        itemName = itemName.replace(/^\$?\s*\d+\s*x?\s*/i, '');
        itemName = itemName.replace(/\s+\$.*$/, '');

        if (itemName.length > 0) {
          items.push({
            name: itemName,
            price: Math.round(price * 100),
          });
        }
      }
    }
  }

  return items;
};

export const parseReceipt = async (file: File): Promise<ParsedReceipt> => {
  try {
    const result = await Tesseract.recognize(file, 'eng', {
      logger: (m) => {
        if (m.status === 'recognizing text') {
          console.log(`OCR Progress: ${Math.round(m.progress * 100)}%`);
        }
      },
    });

    const text = result.data.text;
    const lines = text.split('\n').map((line) => line.trim()).filter((line) => line.length > 0);

    let subtotal = 0;
    let tax = 0;
    let tip = 0;
    let total = 0;

    for (const line of lines) {
      const lowerLine = line.toLowerCase();

      if (/\bsubtotal\b/i.test(lowerLine)) {
        const amount = extractAmount(line);
        if (amount !== null && amount > 0) {
          subtotal = amount;
        }
      } else if (/\btax\b/i.test(lowerLine) && !/sales|service/i.test(lowerLine)) {
        const amount = extractAmount(line);
        if (amount !== null && amount > 0) {
          tax = amount;
        }
      } else if (/\b(tip|gratuity)\b/i.test(lowerLine)) {
        const amount = extractAmount(line);
        if (amount !== null && amount > 0) {
          tip = amount;
        }
      } else if (/\btotal\b/i.test(lowerLine) && !/subtotal/i.test(lowerLine)) {
        const amount = extractAmount(line);
        if (amount !== null && amount > 0) {
          total = amount;
        }
      }
    }

    const items = parseLineItems(lines);

    if (total === 0 && subtotal > 0) {
      total = subtotal + tax + tip;
    }

    if (subtotal === 0 && items.length > 0) {
      subtotal = items.reduce((sum, item) => sum + item.price, 0);
      if (total === 0) {
        total = subtotal + tax + tip;
      }
    }

    return {
      items,
      subtotal,
      tax,
      tip,
      total,
      rawText: text,
      confidence: result.data.confidence || 0,
    };
  } catch (error) {
    console.error('OCR parsing error:', error);
    throw new Error('Failed to parse receipt. Please try another image or enter details manually.');
  }
};
