const mongoose = require('mongoose');

const StoredImageSchema = new mongoose.Schema(
  {
    filename: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    mimeType: {
      type: String,
      required: true,
      default: 'image/jpeg'
    },
    sizeBytes: {
      type: Number,
      required: true
    },
    data: {
      type: Buffer,
      required: true
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model('StoredImage', StoredImageSchema);
