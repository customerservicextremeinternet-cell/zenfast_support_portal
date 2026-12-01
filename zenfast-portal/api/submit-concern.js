import { google } from 'googleapis';
import { Readable } from 'stream';

function generateTicketNumber() {
  const year = new Date().getFullYear();
  const randomDigits = Math.floor(100000 + Math.random() * 900000);
  return `ZF-${year}-${randomDigits}`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    const {
      customerName,
      contactNumber,
      email,
      concernCategory,
      preferredContact,
      subject,
      description,
      voucherUsername,
      fileName,
      fileType,
      fileData
    } = body;

    if (!customerName || !contactNumber || !email || !concernCategory || !preferredContact || !subject || !description) {
      return res.status(400).json({ success: false, message: 'Missing required fields.' });
    }

    const auth = new google.auth.GoogleAuth({
      credentials: {
        client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
        private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      },
      scopes: ['https://www.googleapis.com/auth/drive.file'],
    });

    const drive = google.drive({ version: 'v3', auth });
    const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
    const ticketNumber = generateTicketNumber();

    let attachmentDriveId = null;

    if (fileData && fileName) {
      const buffer = Buffer.from(fileData, 'base64');
      if (buffer.length > 3.2 * 1024 * 1024) {
        return res.status(400).json({ success: false, message: 'File exceeds upload size limit (~3MB).' });
      }

      const uploadedAttachment = await drive.files.create({
        requestBody: {
          name: `${ticketNumber}_${fileName}`,
          parents: [folderId],
        },
        media: {
          mimeType: fileType || 'application/octet-stream',
          body: Readable.from(buffer),
        },
        fields: 'id',
      });

      attachmentDriveId = uploadedAttachment.data.id;
    }

    const ticketRecord = {
      ticketNumber,
      status: 'Open',
      submittedAt: new Date().toISOString(),
      customerName,
      contactNumber,
      email,
      concernCategory,
      preferredContact,
      subject,
      description,
      voucherUsername: voucherUsername || '',
      attachmentDriveId,
    };

    await drive.files.create({
      requestBody: {
        name: `${ticketNumber}.json`,
        mimeType: 'application/json',
        parents: [folderId],
      },
      media: {
        mimeType: 'application/json',
        body: Readable.from(Buffer.from(JSON.stringify(ticketRecord, null, 2))),
      },
      fields: 'id',
    });

    return res.status(200).json({
      success: true,
      ticketNumber,
    });
  } catch (error) {
    console.error('Drive upload error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to upload concern to Google Drive.',
    });
  }
}