import React, { useState, useCallback } from 'react';
import { Download, Eraser, Layers, ChevronLeft, ChevronRight, CheckCircle2, AlertCircle, FileInput, Scan, Grid, Ratio } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';

import FileUpload from './components/FileUpload';
import PDFViewer from './components/PDFViewer';
import Button from './components/Button';
import PageSelectorModal from './components/PageSelectorModal';
import { loadPDF, cropAndSavePDF, parsePageRange, formatPageRange } from './services/pdfService';
import { NormalizedRect, PageCropMap, AppStatus } from './types';

function App() {
  const [status, setStatus] = useState<AppStatus>(AppStatus.IDLE);
  const [file, setFile] = useState<File | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [cropMap, setCropMap] = useState<PageCropMap>({});
  const [notification, setNotification] = useState<{msg: string, type: 'success' | 'error'} | null>(null);

  // Crop Ratio State
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);

  // Range Strings
  const [applyRangeStr, setApplyRangeStr] = useState("");
  const [exportRangeStr, setExportRangeStr] = useState("");

  // Modal State
  const [modalConfig, setModalConfig] = useState<{
    isOpen: boolean;
    type: 'APPLY' | 'EXPORT';
    title: string;
    initialSelection: number[];
  }>({
    isOpen: false,
    type: 'APPLY',
    title: '',
    initialSelection: []
  });

  // Handlers
  const handleFileSelect = async (selectedFile: File) => {
    setStatus(AppStatus.LOADING_PDF);
    setFile(selectedFile);
    try {
      const doc = await loadPDF(selectedFile);
      setPdfDoc(doc);
      setTotalPages(doc.numPages);
      setCurrentPage(1);
      setCropMap({});
      setExportRangeStr("");
      setApplyRangeStr("");
      setAspectRatio(null); // Reset ratio default
      setStatus(AppStatus.READY);
      showNotification("PDF loaded successfully", 'success');
    } catch (err) {
      console.error(err);
      setStatus(AppStatus.ERROR);
      showNotification("Failed to load PDF", 'error');
    }
  };

  const showNotification = (msg: string, type: 'success' | 'error') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 3000);
  };

  const handleCropChange = useCallback((rect: NormalizedRect | null) => {
    setCropMap(prev => {
      const newMap = { ...prev };
      if (rect) {
        newMap[currentPage] = rect;
      } else {
        delete newMap[currentPage];
      }
      return newMap;
    });
  }, [currentPage]);

  const handleApplyToAll = () => {
    const currentCrop = cropMap[currentPage];
    if (!currentCrop) {
      showNotification("Select a crop area first", 'error');
      return;
    }
    
    const newMap: PageCropMap = {};
    for (let i = 1; i <= totalPages; i++) {
      newMap[i] = { ...currentCrop };
    }
    setCropMap(newMap);
    showNotification("Applied crop to all pages", 'success');
  };

  const handleApplyRange = () => {
    const currentCrop = cropMap[currentPage];
    if (!currentCrop) {
      showNotification("Select a crop area first", 'error');
      return;
    }

    const pages = parsePageRange(applyRangeStr, totalPages);
    if (pages.length === 0) {
      showNotification("Invalid page range", 'error');
      return;
    }

    setCropMap(prev => {
      const newMap = { ...prev };
      pages.forEach(p => {
        newMap[p] = { ...currentCrop };
      });
      return newMap;
    });
    showNotification(`Applied crop to ${pages.length} pages`, 'success');
  };

  const handleResetCurrent = () => {
    handleCropChange(null);
  };

  const handleResetAll = () => {
    setCropMap({});
    showNotification("All crops reset", 'success');
  };

  const handleDownload = async () => {
    if (!file) return;
    
    // Determine which pages to export
    let pagesToExport: number[] | undefined = undefined;
    if (exportRangeStr.trim()) {
      pagesToExport = parsePageRange(exportRangeStr, totalPages);
      if (pagesToExport.length === 0) {
        showNotification("Invalid export page range", 'error');
        return;
      }
    }

    setStatus(AppStatus.PROCESSING);
    try {
      const modifiedPdfBytes = await cropAndSavePDF(file, cropMap, totalPages, pagesToExport);
      
      const blob = new Blob([modifiedPdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cropped-${file.name}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      setStatus(AppStatus.SUCCESS);
      showNotification("PDF Downloaded!", 'success');
      setTimeout(() => setStatus(AppStatus.READY), 2000);
    } catch (error) {
      console.error(error);
      setStatus(AppStatus.ERROR);
      showNotification("Error generating PDF", 'error');
    }
  };

  const changePage = (delta: number) => {
    const next = currentPage + delta;
    if (next >= 1 && next <= totalPages) {
      setCurrentPage(next);
    }
  };

  const openPageSelector = (type: 'APPLY' | 'EXPORT') => {
    const currentStr = type === 'APPLY' ? applyRangeStr : exportRangeStr;
    const initial = parsePageRange(currentStr, totalPages);
    
    setModalConfig({
        isOpen: true,
        type,
        title: type === 'APPLY' ? 'Select Pages to Apply Crop' : 'Select Pages to Export',
        initialSelection: initial
    });
  };

  const handleModalConfirm = (selected: number[]) => {
    const rangeStr = formatPageRange(selected);
    if (modalConfig.type === 'APPLY') {
        setApplyRangeStr(rangeStr);
    } else {
        setExportRangeStr(rangeStr);
    }
    setModalConfig(prev => ({ ...prev, isOpen: false }));
  };

  const currentCrop = cropMap[currentPage] || null;
  const hasCrops = Object.keys(cropMap).length > 0;

  // Aspect Ratio Options
  const ratioOptions = [
    { label: 'Free', value: null },
    { label: 'Square (1:1)', value: 1 },
    { label: 'Standard (4:3)', value: 4/3 },
    { label: 'Widescreen (16:9)', value: 16/9 },
    { label: 'A4 Portrait', value: 1 / 1.414 }, // 210/297
    { label: 'A4 Landscape', value: 1.414 }, // 297/210
  ];

  return (
    <div className="min-h-screen flex flex-col font-sans">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 shadow-sm z-10">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <div className="bg-indigo-600 text-white p-1.5 rounded-lg">
               <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6.13 1L6 16a2 2 0 0 0 2 2h15"></path><path d="M1 6.13L16 6a2 2 0 0 1 2 2v15"></path></svg>
            </div>
            <h1 className="text-xl font-bold text-slate-800 tracking-tight">Precision PDF Cropper</h1>
          </div>
          {status !== AppStatus.IDLE && (
            <Button variant="ghost" onClick={() => window.location.reload()} className="text-sm">
              Start Over
            </Button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-grow bg-slate-50 p-4 md:p-8 overflow-y-auto">
        <div className="max-w-6xl mx-auto">
          
          {/* Notification Toast */}
          {notification && (
            <div className={`fixed top-20 right-4 z-50 px-4 py-3 rounded-lg shadow-lg flex items-center space-x-2 animate-bounce-in
              ${notification.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}
            `}>
              {notification.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
              <span className="font-medium">{notification.msg}</span>
            </div>
          )}

          {status === AppStatus.IDLE && (
            <div className="max-w-xl mx-auto mt-12">
              <div className="text-center mb-8">
                <h2 className="text-3xl font-bold text-slate-900 mb-3">Crop your PDF files with ease</h2>
                <p className="text-slate-500 text-lg">Secure client-side processing. Your files never leave your browser.</p>
              </div>
              <FileUpload onFileSelect={handleFileSelect} />
            </div>
          )}

          {(status === AppStatus.LOADING_PDF) && (
            <div className="flex flex-col items-center justify-center h-64 mt-12">
               <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mb-4"></div>
               <p className="text-slate-600 font-medium">Loading document...</p>
            </div>
          )}

          {(status === AppStatus.READY || status === AppStatus.PROCESSING || status === AppStatus.SUCCESS || status === AppStatus.ERROR) && pdfDoc && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
              
              {/* Left Column: Canvas */}
              <div className="lg:col-span-2 flex flex-col items-center">
                <div className="bg-white p-1 rounded shadow-sm border border-slate-200 mb-4 flex items-center space-x-4">
                  <button 
                    onClick={() => changePage(-1)} 
                    disabled={currentPage === 1}
                    className="p-2 hover:bg-slate-100 rounded disabled:opacity-30 transition-colors"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <span className="font-medium text-slate-700 w-32 text-center text-sm">
                    Page {currentPage} of {totalPages}
                  </span>
                  <button 
                    onClick={() => changePage(1)} 
                    disabled={currentPage === totalPages}
                    className="p-2 hover:bg-slate-100 rounded disabled:opacity-30 transition-colors"
                  >
                    <ChevronRight size={20} />
                  </button>
                </div>

                <div className="relative w-full flex justify-center bg-slate-200/50 rounded-lg p-4 border border-slate-200">
                   <div className="relative shadow-lg">
                     <PDFViewer 
                        pdfDoc={pdfDoc}
                        pageNumber={currentPage}
                        scale={1.2}
                        currentCrop={currentCrop}
                        onCropChange={handleCropChange}
                        aspectRatio={aspectRatio}
                     />
                   </div>
                </div>
                <div className="mt-2 text-xs text-slate-400 text-center flex flex-col gap-1">
                   <span>Click and drag to crop. {aspectRatio ? "Edges are locked due to fixed aspect ratio." : "Use handles to resize."}</span>
                </div>
              </div>

              {/* Right Column: Controls */}
              <div className="lg:col-span-1 space-y-6 sticky top-8">
                
                {/* Crop Management Card */}
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
                   <h3 className="text-sm uppercase tracking-wide text-slate-500 font-bold mb-4 flex items-center gap-2">
                     <Scan size={16}/> Crop Selection
                   </h3>
                   
                   <div className="space-y-4">
                      {/* Ratio Selector */}
                      <div className="mb-4">
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase flex items-center gap-1">
                           <Ratio size={12} /> Crop Ratio
                        </label>
                        <select 
                           className="w-full text-sm border-slate-300 rounded-md border p-2 focus:ring-2 focus:ring-indigo-500 outline-none bg-slate-50 hover:bg-white transition-colors cursor-pointer"
                           value={aspectRatio === null ? "null" : aspectRatio}
                           onChange={(e) => {
                             const val = e.target.value === "null" ? null : parseFloat(e.target.value);
                             setAspectRatio(val);
                             handleCropChange(null); // Reset crop when ratio changes to avoid invalid shapes
                           }}
                        >
                            {ratioOptions.map(opt => (
                                <option key={opt.label} value={opt.value ?? "null"}>{opt.label}</option>
                            ))}
                        </select>
                      </div>

                      <div className="h-px bg-slate-100"></div>

                      {/* Current Page */}
                      <div>
                        <div className="flex justify-between items-center mb-2">
                          <span className="text-xs font-semibold text-slate-700 uppercase">Page {currentPage}</span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded ${currentCrop ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500'}`}>
                             {currentCrop ? 'Selected' : 'None'}
                          </span>
                        </div>
                        <Button 
                          onClick={handleResetCurrent} 
                          variant="secondary" 
                          className="w-full justify-center text-xs h-8"
                          disabled={!currentCrop}
                        >
                          <Eraser size={14} className="mr-2" />
                          Clear Selection
                        </Button>
                      </div>

                      <div className="h-px bg-slate-100"></div>

                      {/* Apply to Range */}
                      <div>
                         <label className="block text-xs font-semibold text-slate-700 mb-1.5 uppercase">
                           Apply Current Crop To:
                         </label>
                         <div className="flex gap-2 mb-2">
                           <input 
                              type="text" 
                              value={applyRangeStr}
                              onChange={(e) => setApplyRangeStr(e.target.value)}
                              placeholder="e.g. 1-3, 5"
                              className="flex-1 min-w-0 border-slate-300 rounded-md text-sm px-3 py-1.5 focus:ring-2 focus:ring-indigo-500 border outline-none placeholder:text-slate-300"
                           />
                           <button 
                             onClick={() => openPageSelector('APPLY')}
                             className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-md border border-slate-200 transition-colors"
                             title="Select Pages from Grid"
                           >
                             <Grid size={16} />
                           </button>
                           <Button 
                              onClick={handleApplyRange} 
                              variant="primary" 
                              className="px-3 py-1.5 h-[34px]"
                              disabled={!currentCrop || !applyRangeStr}
                              title="Apply to Range"
                           >
                              <CheckCircle2 size={16} />
                           </Button>
                         </div>
                         <Button 
                            onClick={handleApplyToAll} 
                            variant="ghost" 
                            className="w-full justify-center text-xs h-8 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50"
                            disabled={!currentCrop}
                         >
                            <Layers size={14} className="mr-2" /> Apply to All Pages
                         </Button>
                      </div>
                   </div>
                </div>

                {/* Export Card */}
                <div className="bg-indigo-50 rounded-xl border border-indigo-100 p-5">
                  <h3 className="text-sm uppercase tracking-wide text-indigo-800 font-bold mb-4 flex items-center gap-2">
                    <Download size={16}/> Export Options
                  </h3>

                  <div className="mb-5">
                    <label className="block text-xs font-semibold text-indigo-800/70 mb-1.5 uppercase">
                      Pages to Include in PDF
                    </label>
                    <div className="flex gap-2">
                      <input 
                          type="text" 
                          value={exportRangeStr}
                          onChange={(e) => setExportRangeStr(e.target.value)}
                          placeholder={`All (1-${totalPages})`}
                          className="flex-1 min-w-0 border-indigo-200 rounded-md text-sm px-3 py-2 focus:ring-2 focus:ring-indigo-500 border bg-white outline-none placeholder:text-slate-400"
                      />
                      <button 
                         onClick={() => openPageSelector('EXPORT')}
                         className="p-2 bg-white hover:bg-indigo-100 text-indigo-600 rounded-md border border-indigo-200 transition-colors"
                         title="Select Pages from Grid"
                       >
                         <Grid size={16} />
                       </button>
                    </div>
                    <p className="text-[10px] text-indigo-400 mt-1.5">
                      Leave empty to export all pages.
                    </p>
                  </div>

                  <div className="flex justify-between items-center mb-4 text-sm border-t border-indigo-100 pt-3">
                    <span className="text-indigo-800/80">Pages with crops:</span>
                    <span className="font-bold text-indigo-700 bg-white px-2 py-0.5 rounded border border-indigo-100">
                      {Object.keys(cropMap).length}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <Button 
                      onClick={handleResetAll} 
                      variant="ghost" 
                      className="w-full text-xs text-red-500 hover:text-red-600 hover:bg-red-50 h-8"
                      disabled={!hasCrops}
                    >
                      Reset All Crops
                    </Button>

                    <Button 
                      onClick={handleDownload} 
                      className="w-full shadow-md shadow-indigo-200"
                      isLoading={status === AppStatus.PROCESSING}
                    >
                      Download Cropped PDF
                    </Button>
                  </div>
                </div>

              </div>
            </div>
          )}

          {/* Page Selector Modal */}
          <PageSelectorModal 
            isOpen={modalConfig.isOpen}
            title={modalConfig.title}
            totalPages={totalPages}
            initialSelection={modalConfig.initialSelection}
            cropsMap={cropMap}
            onConfirm={handleModalConfirm}
            onClose={() => setModalConfig(prev => ({...prev, isOpen: false}))}
          />
        </div>
      </main>
    </div>
  );
}

export default App;