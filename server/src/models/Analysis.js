import mongoose from 'mongoose';

const analysisSchema = new mongoose.Schema({
  sessionId: { type: String, required: true, index: true },
  language: { type: String, default: 'cpp' },
  sourceCode: { type: String, required: true, maxlength: 20000 },
  result: { type: mongoose.Schema.Types.Mixed, required: true }
}, { timestamps: true });

export default mongoose.models.Analysis || mongoose.model('Analysis', analysisSchema);
