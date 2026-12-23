import React from "react";
import { CircularProgress, IconButton } from "@mui/material";
import PrintIcon from "@mui/icons-material/Print";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import FileDownloadIcon from "@mui/icons-material/FileDownload";

const PrintSection = ({ exportExcel, exportPdf, handlePrint, isExporting = false }) => {
  return (
    <>
      <IconButton aria-label="pdf" color="error" onClick={exportPdf} disabled={isExporting}>
        <PictureAsPdfIcon fontSize="inherit" />
      </IconButton>
      <IconButton aria-label="excel" color="success" onClick={exportExcel} disabled={isExporting}>
        {isExporting ? <CircularProgress size={18} color="inherit" /> : <FileDownloadIcon fontSize="inherit" />}
      </IconButton>
      <IconButton aria-label="print" color="primary" onClick={handlePrint} disabled={isExporting}>
        <PrintIcon fontSize="inherit" />
      </IconButton>
    </>
  );
};

export default PrintSection;
