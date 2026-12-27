import { defaultCrest } from '../currentSchool';
import { Award, Printer } from 'lucide-react';
import type { DigitalCertificate } from '../data';
import { certificateTemplate, resolveCertificateDesign } from '../certificateTemplates';
import { Button, Modal } from './ui';
import { useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import '../certificate.css';

export interface CertificateDocumentProps {
  certificate: DigitalCertificate;
  recipientName: string;
  schoolName: string;
  crest?: string;
}

export function CertificateDocument({
  certificate,
  recipientName,
  schoolName,
  crest,
}: CertificateDocumentProps) {
  const template = certificateTemplate(certificate.templateId);
  const design = resolveCertificateDesign(certificate, schoolName, crest);
  const textLength = [
    recipientName,
    certificate.type,
    design.title,
    design.subtitle,
    design.citation,
    design.schoolName,
    design.signerName,
    design.signerTitle,
    design.secondSignerName,
    design.secondSignerTitle,
  ].join('').length;
  return (
    <div className="certificate-sheet">
      <article
        className={`certificate-art certificate-layout-${template.layout} certificate-palette-${design.palette} certificate-font-${design.font} ${recipientName.length > 60 ? 'has-long-name' : ''} ${design.title.length > 50 ? 'has-long-title' : ''} ${design.citation.length > 260 ? 'has-long-copy' : ''}`}
        aria-label={`${certificate.type} awarded to ${recipientName}`}
        style={
          {
            '--certificate-text-scale': Math.max(0.55, Math.min(1, 850 / textLength)),
          } as CSSProperties
        }
      >
        <div className="certificate-decoration" aria-hidden="true" />
        <div className="certificate-content">
          <div className="certificate-school">
            <img src={design.crest || defaultCrest} alt="" />
            <span>{design.schoolName}</span>
          </div>
          <h2 className="certificate-title">{design.title}</h2>
          <p className="certificate-subtitle">{design.subtitle}</p>
          <h3 className="certificate-recipient">{recipientName}</h3>
          <p className="certificate-achievement">{certificate.type}</p>
          <p className="certificate-citation">{design.citation}</p>
          <div className="certificate-signing">
            <div>
              <strong>{design.signerName || 'Headteacher'}</strong>
              <span>{design.signerTitle}</span>
            </div>
            <div className="certificate-seal">
              <Award aria-hidden="true" />
              {design.secondSignerName && <span>{certificate.date}</span>}
            </div>
            {design.secondSignerName ? (
              <div>
                <strong>{design.secondSignerName}</strong>
                <span>{design.secondSignerTitle}</span>
              </div>
            ) : (
              <div>
                <strong>{certificate.date}</strong>
                <span>Date awarded</span>
              </div>
            )}
          </div>
        </div>
      </article>
    </div>
  );
}

export function CertificateViewer(props: CertificateDocumentProps & { onClose: () => void }) {
  const [zoom, setZoom] = useState(false);
  return (
    <Modal title="Awarded certificate" onClose={props.onClose} wide>
      {createPortal(
        <style media="print">{'@page { size: A4 landscape; margin: 10mm; }'}</style>,
        document.head,
      )}
      <div
        className={`certificate-view-scroll ${zoom ? 'is-zoomed' : ''}`}
        tabIndex={zoom ? 0 : undefined}
        aria-label="Certificate preview"
      >
        <div className="certificate-print">
          <CertificateDocument {...props} />
        </div>
      </div>
      <div className="modal-actions">
        <Button variant="secondary" onClick={() => setZoom(!zoom)}>
          {zoom ? 'Fit preview' : 'Zoom preview'}
        </Button>
        <Button onClick={() => window.print()}>
          <Printer size={16} />
          Print / Save PDF
        </Button>
      </div>
    </Modal>
  );
}
