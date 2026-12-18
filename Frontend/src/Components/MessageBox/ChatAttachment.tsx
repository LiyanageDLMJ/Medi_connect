import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { downloadPrivateFile, fetchPrivateFile } from '../../api/files';

type Props = { fileUrl: string; fileType?: string };

const imageStyle = { maxWidth: '180px', borderRadius: 8 };

// Chat files need the user's token, so they are fetched first and then shown.
const ChatAttachment: React.FC<Props> = ({ fileUrl, fileType }) => {
  const isPrivate = fileUrl.startsWith('/files/chat/');
  const isImage = Boolean(fileType?.startsWith('image/'));
  const [imageSrc, setImageSrc] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isPrivate || !isImage) return;
    let active = true;
    let objectUrl = '';
    fetchPrivateFile(fileUrl)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setImageSrc(objectUrl);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileUrl, isPrivate, isImage]);

  if (!isPrivate) {
    // Images sent before files became private are still on Cloudinary
    return isImage && fileUrl.startsWith('https://') ? (
      <img src={fileUrl} alt="attachment" style={imageStyle} />
    ) : (
      <span>File not available</span>
    );
  }

  if (isImage) {
    if (failed) return <span>Image not available</span>;
    return imageSrc ? <img src={imageSrc} alt="attachment" style={imageStyle} /> : <span>Loading image...</span>;
  }

  return (
    <button
      type="button"
      style={{ color: '#3b82f6', background: 'none', border: 'none', cursor: 'pointer' }}
      onClick={(e) => {
        e.stopPropagation();
        downloadPrivateFile(fileUrl, 'document.pdf').catch((err) => toast.error(err.message));
      }}
    >
      📄 Download Document
    </button>
  );
};

export default ChatAttachment;
