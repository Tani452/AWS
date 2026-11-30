import asyncio
import os
import edge_tts

OUTPUT_DIR = "frontend/public/audio"
os.makedirs(OUTPUT_DIR, exist_ok=True)

VOICES = {
    'hi': 'hi-IN-SwaraNeural',
    'en': 'en-IN-NeerjaExpressiveNeural',
    'gu': 'gu-IN-DhwaniNeural',
    'mr': 'mr-IN-AarohiNeural',
    'ta': 'ta-IN-PallaviNeural',
    'bn': 'bn-IN-TanishaaNeural',
    'te': 'te-IN-ShrutiNeural',
    'kn': 'kn-IN-SapnaNeural',
    'pa': 'en-IN-PrabhatNeural',
}

AUDIO_TASKS = [
    # 1. tagline -> tagline_{lang}.mp3
    {
        'file_prefix': 'tagline',
        'texts': {
            'en': 'Kaarigar. Your AI Artisan Business Manager.',
            'hi': 'कारीगर। कारीगरों का अपना डिजिटल व्यापार साथी।',
            'gu': 'કારીગર. કારીગરોનો પોતાનો ડિજિટલ વેપાર સાથી.',
            'mr': 'कारीगर. कारागिरांचा आपला डिजिटल व्यवसाय साथीदार.',
            'ta': 'காரிகர். உங்கள் கைவினை வணிக மேலாளர்.',
            'bn': 'কারিগর। আপনার ডিজিটাল ব্যবসা সহযোগী।',
            'te': 'కారికర్. మీ డిజిటల్ వ్యాపార సహాయకుడు.',
            'kn': 'ಕಾರಿಗರ್. ನಿಮ್ಮ ಡಿಜಿಟಲ್ ವ್ಯಾಪಾರ ಸಹಾಯಕ.',
            'pa': 'Kaarigar. Tuhada digital vyapaar saathi.',
        }
    },
    # 2. welcomeListenInstruction -> welcome_{lang}.mp3
    {
        'file_prefix': 'welcome',
        'texts': {
            'en': 'Namaste! Kaarigar helps you turn your handcrafted creations into digital catalogs and online sales in minutes.',
            'hi': 'नमस्ते! कारीगर आपके हस्तशिल्प को कुछ ही मिनटों में ऑनलाइन दुकान और कैटलॉग में बदलने में मदद करता है।',
            'gu': 'નમસ્તે! કારીગર તમારી હસ્તકળાને થોડી જ મિનિટોમાં ઓનલાઇન દુકાન અને કેટેલોગમાં ફેરવવામાં મદદ કરે છે.',
            'mr': 'नमस्ते! कारीगर तुमच्या हस्तकलेला काही मिनिटांत ऑनलाइन दुकानात रूपांतरित करण्यात मदत करतो.',
            'ta': 'வணக்கம்! காரிகர் உங்கள் கைவினைப் பொருட்களை சில நிமிடங்களில் ஆன்லைன் கடையாக மாற்ற உதவுகிறது.',
            'bn': 'নমস্কার! কারিগর আপনার হস্তশিল্পকে কয়েক মিনিটের মধ্যে অনলাইন দোকানে পরিণত করতে সাহায্য করে।',
            'te': 'నమస్కారం! కారికర్ మీ హస్తకళను కొన్ని నిమిషాల్లో ఆన్‌లైన్ దుకాణంగా మార్చడంలో సహాయపడుతుంది.',
            'kn': 'ನಮಸ್ಕಾರ! ಕಾರಿಗರ್ ನಿಮ್ಮ ಕರಕುಶಲ ವಸ್ತುಗಳನ್ನು ಕೆಲವೇ ನಿಮಿಷಗಳಲ್ಲಿ ಆನ್‌ಲೈನ್ ಅಂಗಡಿಯಾಗಿ ಪರಿವರ್ತಿಸಲು ಸಹಾಯ ಮಾಡುತ್ತದೆ.',
            'pa': 'Namaste! Kaarigar tuhadi dastkari nu kujh hi mintaan vich online dukan te catalog vich badlan vich madad karda hai.',
        }
    },
    # 3. auth_login -> auth_login_{lang}.mp3
    {
        'file_prefix': 'auth_login',
        'texts': {
            'en': 'Log in to your Kaarigar account to manage your digital shop.',
            'hi': 'अपने कारीगर खाते में लॉग इन करें और अपनी दुकान प्रबंधित करें।',
            'gu': 'તમારા કારીગર ખાતામાં લૉગ ઇન કરો.',
            'mr': 'तुमच्या कारीगर खात्यात लॉग इन करा.',
            'ta': 'உங்கள் காரிகர் கணக்கில் உள்நுழையவும்.',
            'bn': 'আপনার কারিগর অ্যাকাউন্টে লগ ইন করুন।',
            'te': 'మీ కారికర్ ఖాతాలోకి లాగిన్ అవ్వండి.',
            'kn': 'ನಿಮ್ಮ ಕಾರಿಗರ್ ಖಾತೆಗೆ ಲಾಗಿನ್ ಮಾಡಿ.',
            'pa': 'Apne Kaarigar khaate vich login karo.',
        }
    },
    # 4. auth_signup -> auth_signup_{lang}.mp3
    {
        'file_prefix': 'auth_signup',
        'texts': {
            'en': 'Register as a new artisan on Kaarigar and launch your online store.',
            'hi': 'कारीगर पर नए कारीगर के रूप में पंजीकरण करें और अपनी डिजिटल दुकान शुरू करें।',
            'gu': 'કારીગર પર નવા કારીગર તરીકે નોંધણી કરો અને તમારી ઓનલાઇન દુકાન શરૂ કરો.',
            'mr': 'कारीगरवर नवीन कारागीर म्हणून नोंदणी करा आणि तुमचे डिजिटल दुकान सुरू करा.',
            'ta': 'காரிகரில் புதிய கைவினைஞராகப் பதிவு செய்து உங்கள் ஆன்லைன் கடையைத் தொடங்குங்கள்.',
            'bn': 'কারিগর-এ নতুন কারিগর হিসেবে নিবন্ধন করুন এবং আপনার ডিজিটাল দোকান শুরু করুন।',
            'te': 'కారికర్‌లో కొత్త కళాకారుడిగా నమోదు చేసుకుని మీ డిజిటల్ దుకాణాన్ని ప్రారంభించండి.',
            'kn': 'ಕಾರಿಗರ್‌ನಲ್ಲಿ ಹೊಸ ಕುಶಲಕರ್ಮಿಯಾಗಿ ನೋಂದಾಯಿಸಿ ಮತ್ತು ನಿಮ್ಮ ಡಿಜಿಟಲ್ ಅಂಗಡಿಯನ್ನು ಪ್ರಾರಂಭಿಸಿ.',
            'pa': 'Kaarigar te nave karigar vajo register karo te apni digital dukan shuru karo.',
        }
    },
    # 5. success -> success_{lang}.mp3
    {
        'file_prefix': 'success',
        'texts': {
            'en': 'Congratulations! Your craft is successfully added to your Kaarigar shop.',
            'hi': 'बधाई हो! आपका हस्तशिल्प सफलतापूर्वक आपकी कारीगर दुकान में जोड़ दिया गया है।',
            'gu': 'અભિનંદન! તમારી હસ્તકળા સફળતાપૂર્વક તમારી કારીગર દુકાનમાં ઉમેરાઈ ગઈ છે.',
            'mr': 'अभिनंदन! तुमचे हस्तशिल्प यशस्वीरित्या तुमच्या कारीगर दुकानात जोडले गेले आहे.',
            'ta': 'வாழ்த்துக்கள்! உங்கள் கைவினைப் பொருள் வெற்றிகரமாக உங்கள் காரிகர் கடையில் சேர்க்கப்பட்டது.',
            'bn': 'অভিনন্দন! আপনার হস্তশিল্প সফলভাবে আপনার কারিগর দোকানে যুক্ত হয়েছে।',
            'te': 'అభినందనలు! మీ హస్తకళ విజయవంతంగా మీ కారికర్ దుకాణంలో చేర్చబడింది.',
            'kn': 'ಅಭಿನಂದನೆಗಳು! ನಿಮ್ಮ ಕರಕುಶಲ ವಸ್ತು ಯಶಸ್ವಿಯಾಗಿ ನಿಮ್ಮ ಕಾರಿಗರ್ ಅಂಗಡಿಗೆ ಸೇರಿಸಲಾಗಿದೆ.',
            'pa': 'Mubarakbaad! Tuhadi dastkari kamyabi naal Kaarigar dukan vich shamil ho gayi hai.',
        }
    },
    # 6. home -> home_{lang}.mp3
    {
        'file_prefix': 'home',
        'texts': {
            'en': 'Tap Add Product to photograph and describe your craft. Tap My Shop to view your items.',
            'hi': 'नया सामान जोड़ने के लिए बड़ा बटन दबाएं। अपनी वस्तुएं देखने के लिए मेरी दुकान पर जाएं।',
            'gu': 'નવી વસ્તુ ઉમેરવા માટે મોટું બટન દબાવો. તમારો સામાન જોવા માટે મારી દુકાન પર જાઓ.',
            'mr': 'नवीन वस्तू जोडण्यासाठी मोठे बटण दाबा. तुमचा माल पाहण्यासाठी माझ्या दुकानात जा.',
            'ta': 'புதிய கைவினைப் பொருளைச் சேர்க்க பெரிய பொத்தானை அழுத்தவும். உங்கள் பொருட்களைப் பார்க்க என் கடைக்குச் செல்லவும்.',
            'bn': 'নতুন পণ্য যোগ করতে বড় বোতামটি চাপুন। আপনার জিনিসপত্র দেখতে আমার দোকানে যান।',
            'te': 'కొత్త వస్తువును జోడించడానికి పెద్ద బటన్‌ను నొక్కండి. మీ వస్తువులను చూడటానికి నా దుకాణానికి వెళ్లండి.',
            'kn': 'ಹೊಸ ವಸ್ತು ಸೇರಿಸಲು ದೊಡ್ಡ ಬಟನ್ ಒತ್ತಿರಿ. ನಿಮ್ಮ ವಸ್ತುಗಳನ್ನು ನೋಡಲು ನನ್ನ ಅಂಗಡಿಗೆ ಹೋಗಿ.',
            'pa': 'Navaan samaan jodan layi vadda button dabao. Apniyan vastuaan vekhan layi meri dukan te jao.',
        }
    },
]

async def generate_clip(prefix, lang, text):
    voice = VOICES.get(lang, 'hi-IN-SwaraNeural')
    filename = f"{prefix}_{lang}.mp3"
    filepath = os.path.join(OUTPUT_DIR, filename)
    try:
        comm = edge_tts.Communicate(text, voice)
        await comm.save(filepath)
        size = os.path.getsize(filepath)
        print(f"Generated {filename} ({size} bytes) with {voice}")
    except Exception as e:
        print(f"Failed {filename}: {e}")

async def main():
    tasks = []
    for item in AUDIO_TASKS:
        prefix = item['file_prefix']
        for lang, text in item['texts'].items():
            tasks.append(generate_clip(prefix, lang, text))
    
    print(f"Starting generation of {len(tasks)} Kaarigar audio clips...")
    await asyncio.gather(*tasks)
    print("All Kaarigar audio clips generated successfully!")

if __name__ == "__main__":
    asyncio.run(main())
