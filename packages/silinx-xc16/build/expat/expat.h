/* @silinx/xc16 (#7812, #5491): a stand-in for expat, which XC16's cc1 links for its code-coverage tool (xc-covtool, -mcodecov) only. Every
   parser fails: a coverage build reports an error; nothing else in cc1 reads XML. */
#ifndef SILINX_EXPAT_STUB_H
#define SILINX_EXPAT_STUB_H
#define XMLCALL
typedef char XML_Char;
typedef struct XML_ParserStruct *XML_Parser;
enum XML_Status { XML_STATUS_ERROR = 0, XML_STATUS_OK = 1 };
enum XML_Error { XML_ERROR_NONE, XML_ERROR_NO_MEMORY };
typedef void (*XML_StartElementHandler)(void *, const XML_Char *, const XML_Char **);
typedef void (*XML_EndElementHandler)(void *, const XML_Char *);
typedef void (*XML_CharacterDataHandler)(void *, const XML_Char *, int);
static XML_Parser XML_ParserCreate(const XML_Char *e) { (void)e; return 0; }
static void XML_ParserFree(XML_Parser p) { (void)p; }
static void XML_SetElementHandler(XML_Parser p, XML_StartElementHandler s, XML_EndElementHandler e) { (void)p; (void)s; (void)e; }
static void XML_SetCharacterDataHandler(XML_Parser p, XML_CharacterDataHandler h) { (void)p; (void)h; }
static void *XML_GetBuffer(XML_Parser p, int n) { (void)p; (void)n; return 0; }
static enum XML_Status XML_ParseBuffer(XML_Parser p, int n, int f) { (void)p; (void)n; (void)f; return XML_STATUS_ERROR; }
static enum XML_Error XML_GetErrorCode(XML_Parser p) { (void)p; return XML_ERROR_NO_MEMORY; }
static const XML_Char *XML_ErrorString(enum XML_Error c) { (void)c; return "XML parsing is not available in this build"; }
static unsigned long XML_GetCurrentLineNumber(XML_Parser p) { (void)p; return 0; }
#endif
